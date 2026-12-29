import { handleTaskReviewStep } from './task-review-step.js';
import { handleSecurityReviewStepCall } from './security-review-step.js';
import { reviewUnavailable } from '../../workflow/review-unavailable.js';
import type { TrustedRpcContext } from '../request-context.js';
/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The step host: the daemon's `step.call` stream request (Epic c2ba6fa6,
 * Story s11). It runs one of the seven moved step handlers for an MCP
 * forwarder, inside the caller's StepCallContext and with the stream's signal,
 * sends what the handler reports through its progress callback as 'progress'
 * frames (ISSUE-1973e125), and answers with one 'done' frame whose data is the
 * handler's reply envelope, unchanged, or one 'error' frame:
 *
 *   - `step-unknown-tool`: the tool is not in this daemon's table (a forwarder
 *     newer than the daemon);
 *   - `step-failed`: the handler threw instead of returning an envelope, or the
 *     request itself was malformed.
 */

import { handleDesignReviewStep } from './design-review-step.js';
import type { StreamHandler } from '../server.js';
import { getLogger } from '../../shared/logger.js';
import { runInStepContext, requireConnectionExecution } from '../../shared/step-context.js';
import type { StepCallContext, StepClient, StepToolName, ConnectionExecutionContext } from '../../shared/step-context.js';
import { runAnalyzeOneShot } from './analyze-oneshot.js';
import { familyForClient } from '../model-registry.js';
import { runWithClientProviderContext } from '../../analyze/context/shaper-provider.js';
import { handleAnalyzeStep } from './analyze-step/handler.js';
import { handleBuildStep } from './build-step/handler.js';
import { handleTriageStep } from './triage-step/handler.js';
import { handleWorkflowStep } from './workflow-step/handler.js';
import { registerParkOffer } from './workflow-step/park-offer.js';
import { registerSignoff } from './workflow-step/signoff-registration.js';
import { registerWorkflowRunners } from '../../workflow/index.js';
import { gateRepoCall, isFileModifying } from '../repo-call-gate.js';
import { decodeState } from './workflow-step/state.js';

const log = getLogger('daemon:step-host');

/** The tools step.call runs (one list, shared with the MCP forwarders). */
export { STEP_TOOL_NAMES } from '../../shared/step-context.js';
export type { StepToolName } from '../../shared/step-context.js';

/** A step tool's reply: the MCP tool result the handler returns. */
export interface StepEnvelope {
	readonly content: readonly { readonly type: string; readonly text: string }[];
	readonly isError?: boolean | undefined;
}

/** `progress`: report progress, sent as a 'progress' frame before the reply. */
export type StepToolRunner = (args: unknown, signal: AbortSignal, progress?: (data: unknown) => void, execution?: ConnectionExecutionContext, trusted?: TrustedRpcContext) => Promise<StepEnvelope>;

export interface StepHostOptions {
	/** Test seam: replace or add tool runners. */
	readonly tools?: Partial<Record<string, StepToolRunner>> | undefined;
	/** Test seam: the code-review deps the client and signal are added to. */
	/** Test seam: the review deps the signal and progress are added to. */
}

/** The table of the seven tools. Only the review and code-review waits take
 *  the signal and report progress; the other handlers run to completion. */
export function stepToolTable(opts: StepHostOptions = {}): Record<string, StepToolRunner> {
	// The workflow step runs the workflow runners, which the daemon otherwise
	// registers only for its own workflow requests (workflow-rpc.ts). The MCP
	// server registered them at its start while it ran the step in-process.
	// Idempotent.
	registerWorkflowRunners();
	// The team gate offers a refused holder to park their work: it asks this daemon's run store and working tree.
	registerParkOffer();
	// The team gate waits for signoff the policy requires: it registers the completion hook and records through this daemon's lifecycle registry.
	registerSignoff();
	const table: Record<StepToolName, StepToolRunner> = {
		insrc_analyze:          (args, _signal, _progress, execution) => runAnalyzeOneShot(args, {}, execution),
		insrc_analyze_step:     (args, _signal, _progress, execution) => handleAnalyzeStep(args, execution),
		insrc_workflow_step:    (args) => handleWorkflowStep(args),
		insrc_build_step:       (args) => handleBuildStep(args),
		insrc_review_step: (args, _signal, _progress, _execution, trusted) => handleDesignReviewStep(args, trusted),
		insrc_code_review_step: (args, _signal, _progress, _execution, trusted) => handleTaskReviewStep(args, trusted),
		insrc_security_review_step: (args, signal) => handleSecurityReviewStepCall(args, signal),
		insrc_triage:           (args) => handleTriageStep(args),
	};
	return { ...table, ...opts.tools } as Record<string, StepToolRunner>;
}

/** The request's context, checked: a forwarder always sends a cwd. */
function contextOf(raw: unknown): StepCallContext | string {
	if (typeof raw !== 'object' || raw === null) return '`context` (object) is required';
	const c = raw as Record<string, unknown>;
	if (typeof c['cwd'] !== 'string' || c['cwd'].length === 0) return '`context.cwd` (non-empty string) is required';
	if (c['envRepo'] !== undefined && typeof c['envRepo'] !== 'string') return '`context.envRepo` must be a string';
	// The client's identity; the daemon maps it to a model family where a family is
	// needed (familyForClient), so a client no family runs still reaches its tools.
	if (c['client'] !== undefined && c['client'] !== 'claude' && c['client'] !== 'codex' && c['client'] !== 'vibe') return "`context.client` must be 'claude', 'codex' or 'vibe'";
	return {
		cwd: c['cwd'],
		...(typeof c['envRepo'] === 'string' ? { envRepo: c['envRepo'] } : {}),
		...(c['client'] !== undefined ? { client: c['client'] as StepClient } : {}),
	};
}

/** The step tools whose phases are in the repo gate's table, and the name their table rows carry. */
const GATED_STEP_TOOLS: Readonly<Record<string, string>> = { insrc_workflow_step: 'workflow-step', insrc_build_step: 'build-step', insrc_security_review_step: 'security-review-step' };

/** What the step host needs beyond the tool table. */
export interface StepCallHandlerOptions {
	/**
	 * The registered repositories' paths. When given, a phase the repo gate lists as modifying is refused unless the call names an
	 * absolute registered repo (or, for a later phase of a run, the run's token records one). The daemon always gives it; a test of the
	 * tool table alone may leave it out.
	 */
	readonly registeredRepos?: (() => Promise<ReadonlySet<string>>) | undefined;
}

/** The refusal in the step tools' own envelope shape. */
function repoRefusalEnvelope(code: string, message: string): StepEnvelope {
	return { content: [{ type: 'text', text: JSON.stringify({ next: 'error', error: { code, name: 'RepoGateError', message, retryable: false } }, null, 2) }], isError: true };
}

/**
 * The repo gate for one step call: the arguments with the repo checked and the paths made absolute, or the refusal envelope.
 * A later phase of a workflow run carries only its state token; the repo the token recorded when the run started is the one used.
 */
async function gateStepArgs(tool: string, args: unknown, registered: () => Promise<ReadonlySet<string>>): Promise<{ readonly args: unknown } | { readonly refusal: StepEnvelope }> {
	const prefix = GATED_STEP_TOOLS[tool];
	const phase = typeof args === 'object' && args !== null ? (args as { phase?: unknown }).phase : undefined;
	if (prefix === undefined || typeof phase !== 'string') return { args };
	const key = `${prefix}.${phase}`;
	if (!isFileModifying(key)) return { args };
	let runTokenRepo: string | undefined;
	const token = (args as { state?: unknown }).state;
	if (typeof token === 'string' && token.length > 0) {
		// a resumed security review carries only its own continuation state; the step re-checks its repository itself
		if (prefix === 'security-review-step') return { args };
		// a token that cannot be read is left to the step itself, which reports it and writes nothing
		try { runTokenRepo = (await decodeState(token)).intent.repoPath; } catch { return { args }; }
	}
	const checked = await gateRepoCall(key, args, registered, { runTokenRepo });
	return checked.ok ? { args: checked.params } : { refusal: repoRefusalEnvelope(checked.code, checked.message) };
}

/** The `step.call` stream handler over `table`. */
export function createStepCallHandler(table: Record<string, StepToolRunner> = stepToolTable(), opts: StepCallHandlerOptions = {}): StreamHandler {
	return async (params, send, signal, trusted) => {
        const execution = trusted?.connectionExecution;
        const bound = trusted?.connectionSession !== undefined || execution?.mode === 'session-memory';
		const fail = (code: 'step-unknown-tool' | 'step-failed' | 'session-expired' | 'upgrade-required' | 'unsupported-temporary', error: string): void => {
			send({ id: 0, stream: 'error', data: { code, error, recoverable: false } });
		};
        if (bound) {
         try { requireConnectionExecution(execution); } catch { fail('session-expired', 'Connection session is unavailable.'); return; }
         if (execution?.mode !== 'session-memory' || execution.audience !== 'workbench-ui') { fail('unsupported-temporary', 'Temporary connections are unavailable for this operation.'); return; }
        }
		const p = (typeof params === 'object' && params !== null ? params : {}) as { tool?: unknown; args?: unknown; context?: unknown };
		if (typeof p.tool !== 'string' || !Object.hasOwn(table, p.tool)) {
			fail('step-unknown-tool', `step.call: this daemon has no tool '${String(p.tool)}'. Update the daemon and restart it.`);
			return;
		}
        if (bound && !['insrc_analyze', 'insrc_analyze_step'].includes(String(p.tool))) { fail('upgrade-required', 'This operation is unavailable for this connection session.'); return; }
        if (p.tool === 'insrc_review_step' || p.tool === 'insrc_code_review_step') {
         try { reviewUnavailable(p.tool === 'insrc_review_step' ? 'design' : 'code'); }
         catch (error) { fail('step-failed', (error as Error).message); }
         return;
        }
		const ctx = bound && execution ? { cwd: execution.connectionAccess.lookupRoot, envRepo: execution.connectionAccess.lookupRoot, connectionExecution: execution } : contextOf(p.context);
		if (typeof ctx === 'string') {
			fail('step-failed', `step.call: ${ctx}`);
			return;
		}
		const run = table[p.tool]!;
		// Never fails the step: a send that throws (the caller went away) is logged and dropped,
		// and progress reported after the reply is ignored.
		let answered = false;
		const progress = (data: unknown): void => {
			if (answered) return;
            if (execution) { try { execution.assertActive(); } catch { return; } }
			try {
				send({ id: 0, stream: 'progress', data });
			} catch (err) {
				if (!bound) log.debug({ tool: p.tool, err: err instanceof Error ? err.message : String(err) }, 'step.call: a progress frame was not sent');
			}
		};
		let envelope: StepEnvelope;
		try {
			// The step runs in the client provider context of the family the calling
			// client implies (Claude Code → the family running claude), as an MCP call did.
			const family = familyForClient((ctx as StepCallContext).client);
			let stepArgs = p.args;
			if (opts.registeredRepos !== undefined) {
				const gated = await gateStepArgs(p.tool, p.args, opts.registeredRepos);
				if ('refusal' in gated) { answered = true; send({ id: 0, stream: 'done', data: gated.refusal }); return; }
				stepArgs = gated.args;
			}
			const call = (): Promise<StepEnvelope> => run(stepArgs, signal, progress, execution, trusted);
			envelope = await runInStepContext(ctx, () => family !== undefined ? runWithClientProviderContext(family, call) : call());
		} catch (err) {
			answered = true;
			const message = bound ? 'Connection session operation failed.' : err instanceof Error ? err.message : String(err);
			if (!bound) log.warn({ tool: p.tool, err: message }, 'step.call: the handler threw');
			fail('step-failed', message);
			return;
		}
		answered = true;
        if (execution) { try { execution.assertActive(); } catch { fail('session-expired', 'Connection session is unavailable.'); return; } }
		send({ id: 0, stream: 'done', data: envelope });
	};
}

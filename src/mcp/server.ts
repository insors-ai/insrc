import { CODE_REVIEW_INPUT, CODE_REVIEW_PHASES } from './code-review/schema.js';
import { CodeReviewConnections } from './code-review/handler.js';
import { DESIGN_REVIEW_INPUT, DESIGN_REVIEW_PHASES } from './design-review/schema.js';
import { DesignReviewConnections } from './design-review/handler.js';
/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Insrc MCP server.
 *
 * Exposes the analyze framework as an MCP tool surface so Claude
 * Code / Codex CLI (or any spec-conformant MCP client) can invoke
 * the deterministic exploration + synthesizer pipeline over the
 * `insrc_analyze` tool.
 *
 * The step tools (analyze, analyze_step, workflow_step, build_step,
 * review_step, code_review_step, triage) run in the insrc daemon: each call
 * here is forwarded over the daemon's `step.call` request with this process's
 * working directory, INSRC_REPO and the calling client (see forward-step.ts),
 * and the daemon's reply is returned unchanged. This process opens no store
 * and runs no analysis itself (Epic c2ba6fa6, Story s11). Inner model calls are
 * made by the daemon, through the CLI of the calling client when no provider
 * is configured.
 */

import { closeSync, openSync } from 'node:fs';
import { isAbsolute, join, relative } from 'node:path';

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { resolveRepoPath } from './resolve-repo.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

import { getLogger } from '../shared/logger.js';

import { handleDocgen } from './docgen/handler.js';
import type { StepClient } from '../shared/step-context.js';
import type { StepToolName } from '../shared/step-context.js';
import { repoSchemaRefusal, repoSchemaRefusalOfInput } from '../daemon/repo-schema-guard.js';
import { errorEnvelope, forwardStep } from './forward-step.js';
import type { StepMcpEnvelope } from './forward-step.js';
import { mcpProgressSink } from './progress-forward.js';
import type { ProgressEvent } from '../shared/types.js';
import { ArtifactIds } from '../workflow/artifact-ids.js';
import { startRun, pollRun, abortRun, approveWorkflow, correctWorkflow, endWorkflowRecord, reviseWorkflowRecord, resumeDeferredWorkflow, ackDriftWorkflow, proposeDefinitionNoteWorkflow, correctionPresentableWorkflow, revisionPresentableWorkflow, pendingWorkflow, resolveProjectTemp, managedTempCall, type UnaryRpcDeps } from './daemon-stream.js';
import { ARTIFACTS_DIR } from '../workflow/storage.js';
import type { WorkflowPendingError, WorkflowPendingResult } from '../workflow/pending.js';
import { MANAGED_TEMP_INPUT, MANAGED_TEMP_READINESS_INPUT } from '../shared/managed-temp-ipc.js';
import type { ManagedTempReadiness } from '../shared/managed-temp-ipc.js';
import { probeManagedTempSupervisor } from '../shared/managed-temp-launch.js';
import { MANAGED_TEMP_RUN_INPUT, runMcpManagedTemp, supportsManagedTempHostLaunch } from './managed-temp-launch.js';
import type { LaunchReservation } from '../shared/managed-temp-ownership.js';
import type { WorkflowProgress } from '../daemon/workflow-rpc.js';
import { WORKFLOW_NAMES } from '../workflow/types.js';
import type { ZodRawShape } from 'zod';
import { SCHEMA_INPUT, type InsrcSchemaInput, type InsrcToolSchemaRecord, type InsrcToolSchemaRegistry } from './schema/schema.js';
import { handleInsrcSchema } from './schema/handler.js';
import { GUIDE_INPUT, type InsrcGuideInput } from './guide/schema.js';
import { handleInsrcGuide } from './guide/handler.js';

const log = getLogger('mcp:server');

/**
 * Static per-tool metadata for the `insrc_schema` side-registry (sc1), keyed
 * by the exact registered tool name. `phases` mirrors each multi-turn tool's
 * handler phase router VERBATIM — it is hand-maintained against the `case`
 * labels in each `src/mcp/*-step/handler.ts` and MUST be updated in lockstep
 * when a handler gains or renames a phase (a registry test asserts the
 * recorded set matches the expected set, catching an accidental one-sided
 * edit). `dynamicNote` flags a tool whose inner payload is generated during the run,
 * so a lookup returns the fixed outer envelope + this note (ac5). Tools absent
 * from this table are phaseless: they carry a single fixed input shape.
 */
const TOOL_SCHEMA_META: Readonly<Record<string, { phases?: string[]; dynamicNote?: string }>> = {
	insrc_analyze_step: {
		phases: ['start', 'plan', 'narrow', 'bundle'],
		dynamicNote:
			'Multi-turn: each phase after `start` emits JSON the run itself hands back — ' +
			'this is the fixed OUTER call envelope; the run\'s own latest response carries the ' +
			'authoritative inner `schema` (plan / narrow / bundle) to emit next.',
	},
	insrc_workflow_step: {
		phases: ['start', 'plan', 'step', 'synthesize', 'resolve_question', 'review_deferred', 'park', 'resume'],
		dynamicNote:
			'Multi-turn: the plan / step / synthesize bodies are schemas the run hands back — ' +
			'this is the fixed OUTER call envelope; read the inner `schema` from the run\'s latest response.',
	},
	insrc_build_step: {
		phases: ['implement', 'validate'],
		dynamicNote:
			'Multi-turn: the per-phase payload the run hands back is authoritative — ' +
			'this is the fixed OUTER call envelope.',
	},
	insrc_review_step: { phases: [...DESIGN_REVIEW_PHASES] },
	insrc_code_review_step: { phases: [...CODE_REVIEW_PHASES] },
	insrc_security_review_step: { phases: ['start'] },
	insrc_triage: {
		phases: ['start', 'classify'],
	},
	insrc_workflow_run: {
		phases: ['start', 'poll', 'abort'],
		dynamicNote:
			'Async: START (no poll/abort) returns a runId; then POLL { poll, cursor } for ' +
			'progress frames; ABORT { abort } cancels — one input shape, mode-switched by field presence.',
	},
};

const SERVER_INFO = {
	name:    'insrc-analyze',
	version: '0.1.0',
} as const;

// ---------------------------------------------------------------------------
// Tool input schema (zod)
// ---------------------------------------------------------------------------

/**
 * The structured request an agent builds from the user's prompt: the question,
 * the scope it names, and background. Both analyze tools take it; the daemon
 * checks the scope against the repository and the file system.
 */
const ANALYZE_REQUEST = z.object({
	question: z.string().min(1)
		.describe('What to answer, in the user\'s words or tightened by you. Not the whole conversation.'),
	scopeRef: z.object({
		kind:  z.enum(['repo', 'module', 'file', 'symbol', 'connection', 'manifest-dir', 'workspace']),
		value: z.string().min(1)
			.describe('An absolute path for module / file / manifest-dir; for a symbol, `<absolute file path>#<entity name>` (a bare name is not accepted); a connection name; or the repo path.'),
	}).describe('What to analyse. Decide it from the prompt; use `workspace` only when the prompt names no area.'),
	target: z.enum(['code', 'docs', 'data', 'infra', 'generic']).optional()
		.describe('Optional target hint; defaults to code.'),
	sizeHint: z.enum(['XS', 'S', 'M', 'L', 'XL']).optional()
		.describe('Optional. The size you expect; a hint only, as the size is measured.'),
	context: z.string().max(4000).optional()
		.describe('Optional background the user gave that bears on the answer (at most 4000 characters). It never decides the scope.'),
});

/**
 * Input schema for `insrc_analyze`. Kept small on purpose -- most
 * runs need only `focus` + an inferred repo. Extra knobs
 * (`target`, `scope`, `answerType`) exist so a caller who knows
 * they want a specific recipe can bypass the classifier's inference.
 */
const ANALYZE_INPUT = {
	repo: z.string()
		.describe(
			'Absolute path (or registered repo name) the analyze framework ' +
			'should operate on. Must match a repo previously registered via ' +
			'`insrc repo add`. If unset, the daemon\'s default repo (from ' +
			'`INSRC_REPO` env / config) is used; when neither is set, the ' +
			'call fails with a repo-not-found error listing every registered ' +
			'repo.',
		)
		.optional(),
	focus: z.string()
		.min(1)
		.describe(
			'Prompt-only fallback: one-line natural-language framing of what to analyze, run over the whole workspace. E.g. ' +
			'"map the payable extraction module", "does the CLAUDE.md Haiku ' +
			'rule hold?", or "list every registered data source". The ' +
			'framework\'s classifier turns this into a structured intent + ' +
			'picks a deterministic recipe.',
		)
		.optional(),
	request: ANALYZE_REQUEST.optional()
		.describe(
			'Preferred over `focus`: the structured request built from the user\'s prompt (question, scopeRef, optional target, sizeHint, context). ' +
			'Send `request` or `focus`, not both with different text; `target` and `scope` are ignored when `request` is sent.',
		),

	target: z.enum(['code', 'docs', 'data', 'infra', 'generic'])
		.describe(
			'Optional target hint. Skip the classifier\'s target inference ' +
			'when the caller already knows.',
		)
		.optional(),
	scope: z.enum(['XS', 'S', 'M', 'L', 'XL'])
		.describe(
			'Optional. The size you expect the request to be (XS smallest, ' +
			'XL largest). It is a hint only: the size is measured from what ' +
			'the request touches, and the answer reports both.',
		)
		.optional(),
};

// ---------------------------------------------------------------------------
// Public entry
// ---------------------------------------------------------------------------

/**
 * Build the MCP server + register every tool. The caller connects
 * whatever transport it wants (stdio by default; tests use
 * `InMemoryTransport`).
 */
/**
 * Assemble the insrc-mcp server AND expose the sc1 tool-schema registry it
 * builds at registration time. The registry maps each registered tool name to
 * its recorded { rawShape, phases?, dynamicNote? }; `insrc_schema` slices it.
 * Exposed (vs. kept private) so registration integrity — key set == tool set,
 * rawShape object-identity (k1), phases lockstep — is testable without a live
 * transport.
 */
export function buildInsrcMcpServerWithRegistry(options: { review?: ConstructorParameters<typeof CodeReviewConnections>[0] } = {}): {
	server: McpServer;
	schemaRegistry: InsrcToolSchemaRegistry;
} {
	const server = new McpServer(SERVER_INFO, {
		capabilities: {
			tools:     {},
			resources: {},
		},
	});

	// sc1 side-registry: as each tool registers, record the SAME zod raw shape
	// handed to registerTool (k1, no copy) + its static phase/dynamic metadata.
	// `insrc_schema` slices THIS registry; a `schema`-derivation happens on
	// demand in the handler (never stored). `registerAndRecord` has the exact
	// signature of `server.registerTool`, so the callsites below are unchanged
	// apart from the name.
	// A strict-read-analyze CLI session's --mcp-config launches THIS process with
	// INSRC_MCP_TOOL_ALLOWLIST set (see cli-provider.ts's strictMcpConfig) so
	// only the named tools stay enabled -- --allowedTools on the CLI side only
	// pre-approves specific tools without a permission prompt, it never excludes
	// the REST of this server's own tools from being loaded/callable; disabling
	// every other tool here is what actually closes that surface.
	const toolAllowlist = process.env['INSRC_MCP_TOOL_ALLOWLIST'];
	const allowedTools = toolAllowlist !== undefined && toolAllowlist.length > 0
		? new Set(toolAllowlist.split(',').map(t => t.trim()).filter(t => t.length > 0))
		: undefined;

	const schemaRecords = new Map<string, InsrcToolSchemaRecord>();
	const registerTool = server.registerTool.bind(server);
	const registerAndRecord: typeof server.registerTool = ((
		name: string,
		config: { description?: string; inputSchema?: ZodRawShape },
		...rest: unknown[]
	) => {
		// The design protocol rejects unknown top-level fields rather than letting Zod strip them.
		const runtimeConfig=name==='insrc_review_step'?{...config,inputSchema:z.object(config.inputSchema??{}).strict()}:config;
		const result = (registerTool as (...a: unknown[]) => unknown)(name, runtimeConfig, ...rest);
		if (allowedTools !== undefined && !allowedTools.has(name)) {
			(result as { disable: () => void }).disable();
		}
		const meta = TOOL_SCHEMA_META[name] ?? {};
		schemaRecords.set(name, {
			name,
			description: config.description ?? '',
			rawShape: config.inputSchema ?? {},
			...(meta.phases ? { phases: meta.phases } : {}),
			...(meta.dynamicNote ? { dynamicNote: meta.dynamicNote } : {}),
		});
		return result;
	}) as typeof server.registerTool;

	// The seven step tools run in the daemon (Story s11): each call is forwarded
	// over step.call with this process's cwd, INSRC_REPO and the calling client,
	// and the daemon's reply is returned unchanged. Progress is relayed only when
	// the client sent a progress token.
	const forward = (
		tool:    StepToolName,
		rawArgs: unknown,
		extra:   { _meta?: { progressToken?: string | number | undefined } | undefined; sendNotification: (n: never) => Promise<void> },
	): Promise<StepMcpEnvelope> => {
		// an artifact tool refuses an unconverted repository here; insrc_analyze reads no artifact and goes on
		const refusal = tool === 'insrc_analyze' ? undefined : repoSchemaRefusalOfInput(rawArgs);
		if (refusal !== undefined) return Promise.resolve(errorEnvelope('repo-schema-unconverted', 'RepoSchemaError', refusal, false));
		const client = detectClient(server.server.getClientVersion()?.name);
		const token  = extra._meta?.progressToken;
		const sink   = token !== undefined
			? mcpProgressSink((n) => extra.sendNotification(n as never), token)
			: undefined;
		return forwardStep(tool, rawArgs, {
			...(client !== undefined ? { client } : {}),
			...(sink !== undefined ? { onProgress: (data: unknown) => sink(progressEventOf(data)) } : {}),
		});
	};

	registerAndRecord(
		'insrc_temp_resolve',
		{
			title: 'insrc resolve project temp',
			description: 'Resolve the canonical checkout hash and managed temp root for a registered repository. This does not create or allocate payload.',
			inputSchema: { fullProjectPath: z.string().min(1).describe('Full absolute path of the registered checkout or an alias of that checkout.') },
		},
		async ({ fullProjectPath }) => {
			try {
				const location = await resolveProjectTemp(fullProjectPath);
				return { content: [{ type: 'text', text: JSON.stringify(location) }] };
			} catch (error) {
				return errorEnvelope('temp-resolve', 'TempPathError', error instanceof Error ? error.message : String(error), false);
			}
		},
	);

	for (const [name, operation, title, description] of [
		['insrc_temp_allocate', 'allocate', 'insrc allocate project temp', 'Allocate a classified managed temp entry and a renewable lease for the admitted checkout.'],
		['insrc_temp_renew', 'renew', 'insrc renew project temp lease', 'Renew the current verified owner’s scoped temp lease.'],
		['insrc_temp_release', 'release', 'insrc release project temp lease', 'Release a scoped temp lease after all supervised launches have verified quiescence.'],
		['insrc_temp_prepare_launch', 'prepareLaunch', 'insrc prepare managed temp launch', 'Record a single supervised launch reservation before starting the owned launcher. Preparing does not execute or authorize the child to start.'],
		['insrc_temp_pin', 'pin', 'insrc pin temp evidence', 'Hold evidence independently of its lease. Retain the returned retirement token for when the obligation ends.'],
		['insrc_temp_retire_pin', 'retirePin', 'insrc retire temp evidence pin', 'Retire the exact evidence hold using its generation, retirement token and explicit disposition.'],
		['insrc_temp_readiness', 'readiness', 'insrc managed temp readiness', 'Check live peer, checkout admission and managed temp storage without creating payload or authority files.'],
	] as const) {
		const inputSchema: ZodRawShape = operation === 'readiness' ? MANAGED_TEMP_READINESS_INPUT.shape : MANAGED_TEMP_INPUT[operation].shape;
		registerAndRecord(name, { title, description, inputSchema }, async args => {
			try {
				let result: unknown;
				if (operation === 'readiness') {
					const { operation: intended, fullProjectPath } = MANAGED_TEMP_READINESS_INPUT.parse(args);
					const launch = intended === 'launch';
					const readiness = await managedTempCall<{ status: ManagedTempReadiness }>(launch ? 'launchReadiness' : 'readiness', { fullProjectPath });
					const hostSupportsLaunch = supportsManagedTempHostLaunch(server) && (!allowedTools || allowedTools.has('insrc_temp_run_launch'));
					result = launch && readiness.status === 'ready' && (!hostSupportsLaunch || !await probeManagedTempSupervisor())
						? { status: 'unsupported' } : readiness;
				} else result = operation === 'prepareLaunch'
					? { reservationId: (await managedTempCall<LaunchReservation>(operation, args)).reservationId }
					: await managedTempCall(operation, args);
				return { content: [{ type: 'text', text: JSON.stringify(result) }] };
			} catch (error) {
				const message = error instanceof Error ? error.message : String(error);
				if (operation === 'readiness') {
					const status = /unknown method|method not found/i.test(message) ? 'unsupported'
						: /not running|timed out|closed the connection|EPIPE|ECONNRESET/.test(message) ? 'unreachable' : 'failed';
					return { content: [{ type: 'text', text: JSON.stringify({ status }) }] };
				}
				return errorEnvelope('managed-temp', 'TempOwnershipError', message, false);
			}
		});
	}

	registerAndRecord('insrc_temp_run_launch', {
		title: 'Run a prepared managed temp launch',
		description: 'Ask the host to approve the exact command, then consume a prepared reservation through the supervised launcher.',
		inputSchema: MANAGED_TEMP_RUN_INPUT.shape,
		annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false },
	}, async (args, { signal, requestId }) => {
		try {
			const result = await runMcpManagedTemp(server, MANAGED_TEMP_RUN_INPUT.parse(args), signal, requestId);
			return { content: [{ type: 'text', text: JSON.stringify(result) }] };
		} catch (error) {
			return errorEnvelope('managed-temp-launch', 'TempOwnershipError', error instanceof Error ? error.message : String(error), false);
		}
	});

	registerAndRecord(
		'insrc_analyze',
		{
			title: 'insrc analyze',
			description:
				'One-shot analyze: runs the full insrc pipeline server-side and ' +
				'returns a verified, citation-grounded 7-layer bundle (system, ' +
				'focus, summary, structure, surface, artefacts, upstream) in a ' +
				'single tool call. Prefer this variant for STRUCTURAL-MAP ' +
				'questions (module maps, tree layout, entity counts) where no ' +
				'narrow-LLM reasoning is needed; inner LLM calls (if any) go to ' +
				'the daemon\'s configured shaperProvider (Ollama by default).\n\n' +
				'For adherence-check, capability-discovery, or prose-retrieval ' +
				'intents, prefer the sibling tool `insrc_analyze_step` -- it ' +
				'hands narrow-LLM reasoning to YOUR model in-session (better ' +
				'accuracy, no subprocess spawns, no separate billing).\n\n' +
				'Read the user\'s prompt yourself and send a structured `request`: ' +
				'the `question`, the `scopeRef` it names (a module or file path, a ' +
				'symbol, a repo) and any `context`. Send `focus` alone only for a ' +
				'question about the whole workspace.\n\n' +
				'Prefer either analyze tool over Read/Grep/Glob for:\n' +
				'  - "map / explore <module>"\n' +
				'  - "does the codebase already do <X>?"\n' +
				'  - "how does <Y> work?"\n' +
				'  - "does the code follow <rule> from <doc>?"\n' +
				'  - "what conventions does <module> follow?"\n' +
				'  - "list every registered <data source | infra manifest>"\n' +
				'  - Any question a text match alone would answer wrongly or incompletely.\n\n' +
				'Use Read/Grep/Glob instead when a text match alone answers it ' +
				'("where does this text occur?", "show me this function"). ' +
				'Call again with a narrower `request` to drill down. Fall back ' +
				'to Read/Grep/Glob also when the tool returns an empty or ' +
				'clearly off-topic bundle.',
			annotations: {
				readOnlyHint:   true,
				idempotentHint: false,   // running twice can pick a new plan; not idempotent
				openWorldHint:  false,   // scope is the indexed repo, not the open web
			},
			inputSchema: ANALYZE_INPUT,
		},
		async (rawArgs, extra) => forward('insrc_analyze', rawArgs, extra),
	);

	// -------------------------------------------------------------------
	// insrc_analyze_step -- multi-turn variant (plans/mcp-multi-turn-
	// analyze.md). Runs alongside the one-shot tool; the client picks
	// which to invoke. The multi-turn form keeps every LLM reasoning
	// turn in the outer client's session, so no subprocess spawn / no
	// sampling dependency. Phase A supports structural-map fully;
	// narrow-LLM recipes (adherence-check, prose-retrieval, capability-
	// discovery) still fire their inner LLM calls through the daemon's
	// shaperProvider until Phase B lands.
	// -------------------------------------------------------------------
	registerAndRecord(
		'insrc_analyze_step',
		{
			title: 'insrc analyze (multi-turn)',
			description:
				'Phase-driven multi-turn context analyzer. Alternative to ' +
				'`insrc_analyze` for clients that want to keep every LLM ' +
				'reasoning turn in-session (no subprocess spawn, no MCP sampling ' +
				'required). Use when:\n\n' +
				'  - The user asks about a repository\'s code structure, ' +
				'conventions, adherence, reuse candidates, or design decisions.\n' +
				'  - A text match alone would give a wrong or incomplete answer.\n\n' +
				'Use Read/Grep/Glob instead when a text match alone answers it ' +
				'("where does this text occur?", "show me this function").\n\n' +
				'Multi-turn loop:\n\n' +
				'  1. Call phase=\'start\' with a `request` built from the user\'s prompt\n' +
				'     (question + scopeRef), or `focus` alone for a whole-workspace\n' +
				'     question. Server returns\n' +
				'     { next: \'emit_plan\', prompt, schema, state }.\n' +
				'  2. Follow the prompt to emit a JSON object matching the schema\n' +
				'     (the ExplorationPlan). Then call phase=\'plan\' with your\n' +
				'     plan + state.\n' +
				'  3. If the server returns { next: \'emit_narrow\', prompt, schema,\n' +
				'     state, explorationId }, emit the JSON matching the schema and\n' +
				'     call phase=\'narrow\' with your JSON + explorationId + state.\n' +
				'     Repeat until the server returns emit_bundle instead.\n' +
				'  4. Server returns { next: \'emit_bundle\', prompt, schema, state }.\n' +
				'     Emit the bundle JSON, then call phase=\'bundle\' with your\n' +
				'     bundle + state.\n' +
				'  5. Server returns { next: \'done\', markdown } -- render this\n' +
				'     to the user.\n\n' +
				'The `guidance` field on each response explains what to do next ' +
				'in one sentence; the `prompt` + `schema` fields are the ' +
				'authoritative instructions. Preserve `state` verbatim between ' +
				'calls.',
			annotations: {
				readOnlyHint:   true,
				idempotentHint: false,
				openWorldHint:  false,
			},
			inputSchema: {
				phase: z.enum(['start', 'plan', 'narrow', 'bundle'])
					.describe(
						'Which turn of the loop this call carries. Start a new run ' +
						'with `start`, then walk through `plan` -> optional ' +
						'`narrow` (one or more) -> `bundle`. The `narrow` phase is ' +
						'ONLY needed when the prior response was next="emit_narrow"; ' +
						'the server tells you which via the `next` field.',
					),
				// start-only inputs
				focus: z.string().min(1)
					.describe('Only for phase=start. Prompt-only fallback: natural-language framing of what to analyze, over the whole workspace. Prefer `request`.')
					.optional(),
				request: ANALYZE_REQUEST.optional()
					.describe('Only for phase=start. Preferred over `focus`: the structured request built from the user\'s prompt (question, scopeRef, optional target, sizeHint, context). `target` and `scope` are ignored when it is sent.'),
				repo: z.string()
					.describe('Only for phase=start. Absolute repo path; falls back to INSRC_REPO env.')
					.optional(),
				target: z.enum(['code', 'docs', 'data', 'infra', 'generic'])
					.describe('Only for phase=start. Optional target hint.')
					.optional(),
				scope: z.enum(['XS', 'S', 'M', 'L', 'XL'])
					.describe('Only for phase=start. Optional. The size you expect the request to be; a hint only, as the size is measured.')
					.optional(),
				// plan-phase inputs. We type this loosely as an object with
				// the three known top-level fields; ajv still runs a strict
				// pass server-side. Untyped `z.unknown()` compiles to a
				// JSON schema with NO `type` field, which Claude Code's
				// tool-call validator refuses to emit -- observed live on
				// 2026-06-23 when Claude reported "parameter validation is
				// blocking structured plan submission" after repeated
				// retries at phase=start.
				plan: z.object({
					answerType:    z.string(),
					synthesisHint: z.string(),
					explorations:  z.array(z.record(z.string(), z.unknown())),
				})
					.passthrough()
					.describe(
						'Only for phase=plan. The ExplorationPlan JSON your LLM ' +
						'emitted from the prior emit_plan response.',
					)
					.optional(),
				// narrow-phase inputs. Explicit object so the outer LLM's
				// tool-call validator has a shape to satisfy.
				narrow: z.record(z.string(), z.unknown())
					.describe(
						'Only for phase=narrow. The JSON your LLM emitted matching ' +
						'the schema from the prior emit_narrow response (finalizes ' +
						'one narrow-LLM exploration).',
					)
					.optional(),
				explorationId: z.string()
					.describe(
						'Only for phase=narrow. Echo the explorationId from the ' +
						'prior emit_narrow response so the server can cross-check ' +
						'which exploration this narrow output finalizes.',
					)
					.optional(),
				// bundle-phase inputs. Same reasoning: give a typed object
				// with the seven bundle layer keys so the outer LLM's
				// tool-call validator has a shape to satisfy.
				bundle: z.object({
					system:    z.string(),
					focus:     z.string(),
					summary:   z.string(),
					structure: z.string(),
					surface:   z.string(),
					artefacts: z.string(),
					upstream:  z.string(),
				})
					.passthrough()
					.describe(
						'Only for phase=bundle. The AnalyzeContextBundle JSON your ' +
						'LLM emitted from the prior emit_bundle response.',
					)
					.optional(),
				// carried state
				state: z.string()
					.describe(
						'Opaque continuation token from the prior tool response. ' +
						'Required for phase=\'plan\' and phase=\'bundle\'; server ' +
						'generates it on phase=\'start\'.',
					)
					.optional(),
			},
		},
		async (rawArgs, extra) => forward('insrc_analyze_step', rawArgs, extra),
	);

	// -------------------------------------------------------------------
	// insrc_workflow_step — multi-turn workflow runner
	// (docs/plans/workflow-implementation.md). Same multi-turn shape as
	// insrc_analyze_step: server holds state under a 22-char opaque
	// token, hands prompts + schemas to the outer LLM turn by turn.
	// -------------------------------------------------------------------
	registerAndRecord(
		'insrc_workflow_step',
		{
			title: 'insrc workflow (multi-turn)',
			description:
				'Phase-driven multi-turn workflow runner. Supports:\n\n' +
				'  - `define`        — Epic + Stories with citations (Phase B)\n' +
				'  - `design.epic`   — HLD: framework + shared contracts + rollout (Phase C)\n' +
				'  - `design.story`  — LLD: Story contract + tests + optional migration (Phase D)\n' +
				'  - `tracker.push`  — push Epic+Stories to GitHub Issues (Phase F)\n' +
				'  - `tracker.sync`  — pull GitHub Issue status back into artifact meta\n' +
				'  - `tracker.post`  — post HLD/LLD/amendment summary as issue comment\n' +
				'  - `stub`          — Phase A test workflow (echo/echo/echo)\n\n' +
				'Chain: define → design.epic → design.story (per Story) → tracker.*.\n' +
				'Each gate requires human approval: declare the documents with `insrc_present`, ask the user, ' +
				'and only on their explicit yes call `insrc_workflow_approve` (pass `defer` to approve an ISSUE ' +
				'without starting its bugfix chain; `insrc_workflow_resume` starts it later). End a record that ' +
				'will not proceed with `insrc_workflow_end` (withdraw or supersede), after the same present-and-ask. ' +
				'Amendments to the HLD are typed proposals from downstream steps, presented and approved the same way. ' +
				'For a workflow\'s full procedure call `insrc_guide`.\n\n' +
				'Multi-turn loop:\n\n' +
				'  1. phase=\'start\' with { workflow, focus, params? }. Server returns\n' +
				'     { next: \'emit_plan\', prompt, schema, state }.\n' +
				'  2. Emit the plan JSON matching the schema, then phase=\'plan\'\n' +
				'     with plan=<your JSON> + state.\n' +
				'  3. If the server returns { next: \'emit_step\', stepId, prompt,\n' +
				'     schema, state }, emit the JSON matching the schema and call\n' +
				'     phase=\'step\' with stepId + response + state. Repeat until\n' +
				'     you receive emit_synthesize.\n' +
				'  4. Server returns { next: \'emit_synthesize\', prompt, schema, state }.\n' +
				'     Emit the artifact JSON, then phase=\'synthesize\' with artifact + state.\n' +
				'  5. Server returns { next: \'done\', path, markdown, artifact } once\n' +
				'     the artifact has been written to disk. `done` may also carry\n' +
				'     `openQuestions` — the new artifact\'s own still-open questions;\n' +
				'     you MAY resolve them now via phase=\'resolve_question\' (optional).\n\n' +
				'Open-question gate (design.epic / design.story / plan):\n' +
				'  - phase=\'start\' first checks the IMMEDIATE-UPSTREAM artifact\n' +
				'    (design.epic->DEF, design.story->HLD, plan->LLD) for unresolved\n' +
				'    open questions. If any it returns { next: \'resolve_questions\',\n' +
				'    questions: [{ questionId, text, options, recommendation }] } INSTEAD\n' +
				'    of emit_plan. Present each ONE AT A TIME (Resolve / Defer / Ignore),\n' +
				'    then call phase=\'resolve_question\' with { workflow, params,\n' +
				'    questionId, choice? | defer? | ignore?, rationale? }. When it returns\n' +
				'    { next: \'ready\' }, re-call phase=\'start\'. Deferred questions do NOT\n' +
				'    re-trigger; surface them later with phase=\'review_deferred\'\n' +
				'    { params: { epicHash | epicSlug } } -> { next: \'deferred\', questions }.\n\n' +
				'Handing a stage over (team repos): phase=\'park\' { epicHash, storyId?, runToken? } commits the\n' +
				'  unit\'s drafts and a checkpoint of the run to its handoff branch -> { next: \'parked\', branch }.\n' +
				'  phase=\'resume\' { epicHash, storyId?, workflow? } on the next owner\'s clone restores them and returns\n' +
				'  the turn the run stopped at (emit_plan / emit_step / emit_synthesize), or { next: \'restart\' } to start\n' +
				'  the stage afresh. A unit another user holds is refused with team-gate-refused.\n\n' +
				'Common params:\n' +
				'  - design.epic:  { epicSlug }\n' +
				'  - design.story: { epicSlug, storyId }\n' +
				'  - tracker.push: { epicSlug, force? }\n' +
				'  - tracker.sync: { epicSlug }\n' +
				'  - tracker.post: { epicSlug, target: { kind: hld|lld|amendment, storyId?, amendmentId? } }\n\n' +
				'The `guidance` field on each response explains what to do next in ' +
				'one sentence; the `prompt` + `schema` fields are the authoritative ' +
				'instructions. Preserve `state` verbatim between calls.',
			annotations: {
				readOnlyHint:   false,   // writes artifacts to disk
				idempotentHint: false,
				openWorldHint:  false,
			},
			inputSchema: {
				phase: z.enum(['start', 'plan', 'step', 'synthesize', 'resolve_question', 'review_deferred', 'park', 'resume'])
					.describe('Which turn of the loop this call carries.'),
				workflow: z.enum(WORKFLOW_NAMES)
					.describe('For phase=start (which workflow to run), phase=resolve_question (the consuming stage whose upstream artifact to patch) and phase=resume (the stage\'s workflow, only when it cannot be told from the committed artifacts).')
					.optional(),
				focus: z.string().min(1)
					.describe('Only for phase=start. Natural-language framing of the ask.')
					.optional(),
				repo: z.string()
					.describe('For phase=start / park / resume. Absolute path of a registered repo; for the first phase it defaults to the registered repo that contains the session workspace and is sent to the daemon explicitly. The daemon refuses a phase that writes files when the repo is missing or not registered; a later phase takes the repo of its run.')
					.optional(),
				epicHash: z.string()
					.describe('Only for phase=park / resume. The Epic\'s hash.')
					.optional(),
				storyId: z.string()
					.describe('Only for phase=park / resume. The Story to hand over (lowercase, e.g. s1); omit for the Epic itself.')
					.optional(),
				runToken: z.string()
					.describe('Only for phase=park. The state token of the run to park; omitted, the run you own for the unit is found.')
					.optional(),
				params: z.record(z.string(), z.unknown())
					.describe('For phase=start / resolve_question / review_deferred. Workflow-specific params (epicHash, epicSlug, storyId, …).')
					.optional(),
				questionId: z.string()
					.describe('Only for phase=resolve_question. The questionId from a prior resolve_questions / done.openQuestions response.')
					.optional(),
				choice: z.string()
					.describe('Only for phase=resolve_question. The chosen option label/decision (omit when deferring/ignoring).')
					.optional(),
				defer: z.boolean()
					.describe('Only for phase=resolve_question. Set true to defer this question to the review flow (does not re-trigger at stage boundaries).')
					.optional(),
				ignore: z.boolean()
					.describe('Only for phase=resolve_question. Set true to leave this question to downstream judgment.')
					.optional(),
				rationale: z.string()
					.describe('Only for phase=resolve_question. Optional one-line rationale for the choice / defer / ignore.')
					.optional(),
				plan: z.object({
					workflow: z.string(),
					steps:    z.array(z.record(z.string(), z.unknown())),
					rationale: z.string().optional(),
				})
					.passthrough()
					.describe('Only for phase=plan. The WorkflowPlan JSON your LLM emitted.')
					.optional(),
				stepId: z.string()
					.describe('Only for phase=step. Echo the stepId from the prior emit_step response.')
					.optional(),
				response: z.record(z.string(), z.unknown())
					.describe('Only for phase=step. The JSON your LLM emitted matching the emit_step schema.')
					.optional(),
				artifact: z.record(z.string(), z.unknown())
					.describe('Only for phase=synthesize. The artifact JSON matching the emit_synthesize schema.')
					.optional(),
				authorModel: z.string()
					.describe('Only for phase=synthesize. The model authoring this artifact (e.g. the model id you are running as). Omit when not known; never guess.')
					.optional(),
				state: z.string()
					.describe('Opaque continuation token from the prior response. Required after phase=start.')
					.optional(),
			},
		},
		async (rawArgs, extra) => forward('insrc_workflow_step', rawArgs, extra),
	);

	// -------------------------------------------------------------------
	// insrc_build_step — the lean, controller-driven build surface.
	//
	// Unlike insrc_workflow_step, this tool is STATELESS: every call is
	// self-contained given its `target`. The daemon resolves the task,
	// gates it (admission + open questions), templatizes the implement
	// instructions for the CONTROLLER to run, and — for `validate` — runs
	// a read-only agentic verdict session itself. The daemon NEVER edits
	// code in the `implement` phase; the controller (Claude Code / Codex)
	// does the actual editing/testing/committing.
	// -------------------------------------------------------------------
	registerAndRecord(
		'insrc_build_step',
		{
			title: 'insrc build (controller-driven)',
			description:
				'Lean, controller-driven build surface for implementing ONE approved ' +
				'plan Task. The daemon resolves + gates + templatizes; YOU (the ' +
				'controller) do the editing. Stateless — each call is self-contained ' +
				'given `target` (a task id: `#N`, a hierarchical id, or `s1/t3`).\n\n' +
				'Phases:\n\n' +
				'  - `implement` — { target }. The daemon runs the admission gate ' +
				'(plan present + approved + fresh) and returns one of:\n' +
				'      { next: "refused", refusal }            — plan missing/unapproved/stale;\n' +
				'      { next: "implement", taskId, workflowId, issueRef, prompt } — EXECUTE ' +
				'the returned prompt: edit code, run tests, commit. The daemon did NOT edit. ' +
				'The prompt surfaces any design decisions resolved at plan-start (from the ' +
				"Story LLD's meta.questionResolutions). Open questions are resolved at stage " +
				'STARTS via insrc_workflow_step, not here.\n\n' +
				'  - `validate` — { target, tests? }. The DAEMON runs the typecheck and the ' +
				'Task\'s tests itself, then a read-only verdict session against the repo, ' +
				'and returns { next: "done", verdict, passed }. `passed` is the daemon\'s ' +
				'judgment, never a self-report. Pass `tests` to say which test cases (a ' +
				'file and a test title) carry each test the Task names: the daemon runs ' +
				'those files, records a result per case in the Story\'s test record ' +
				'(TESTS.md beside BUILD.md), and fails the Task when a case fails, is ' +
				'skipped or is not found. A wrong mapping returns the error ' +
				'`invalid-test-mapping` and nothing is run.\n\n' +
				'`repo` is the absolute path of a registered repo (default: the registered repo that contains the session workspace, sent explicitly). The daemon refuses implement and validate when the repo is missing or not registered.',
			annotations: {
				readOnlyHint:   false,   // validate runs an agentic session against the repo
				idempotentHint: false,
				openWorldHint:  false,
			},
			inputSchema: {
				phase: z.enum(['implement', 'validate'])
					.describe('Which build step to run.'),
				target: z.string().min(1)
					.describe('Task identifier: `#N`, `owner/repo#N`, a canonical/slug hierarchical id, or `s1/t3`. Ignored for a standalone (no-plan) build.'),
				repo: z.string()
					.describe('Absolute path of a registered repo; defaults to the registered repo that contains the session workspace. The daemon refuses the call when it is missing or not registered.')
					.optional(),
				epicHash: z.string()
					.describe('Optional epic scope for a structural `target` (`s1/t3`) when the repo holds more than one epic — a full or prefix DEF hash naming the epic. Ignored for issue# / hierarchical ids and single-epic dirs.')
					.optional(),
				standalone: z.object({
					standalone:      z.literal(true),
					epicHash:        z.string().optional().describe('Standalone story identity. Required: for a Small build the approved LLD\'s hash; for a Trivial or small-bugfix build (no LLD) the hash of its approved ISSUE, which the ISSUE approval\'s nextCall carries. A no-LLD build without an approved ISSUE is refused.'),
					storyId:         z.string().optional().describe('Standalone story id; defaults to s1.'),
					focus:           z.string().optional().describe('Scope statement — the spec for a no-LLD (Trivial / small-bugfix) build, taken from its approved ISSUE.'),
					sizeClass:       z.string().optional().describe('Triage size class (small / trivial).'),
					triageRationale: z.string().optional().describe('The classifier\'s rationale, stamped on the standalone BUILD record.'),
				})
					.describe('Present for a triage-routed no-plan build (Small implements the approved standalone LLD; Trivial or a small bugfix implements the scope of its approved ISSUE). Bypasses task/tracker resolution.')
					.optional(),
				summary: z.string()
					.describe('Only for phase=validate. OPTIONAL narrative of what this build actually did, in a sentence or two — lands on the BUILD record\'s `body.summary` and renders as `## Summary`. Never synthesised: omit it and the record carries no summary rather than one invented from the task list. Empty / whitespace-only counts as omitted.')
					.optional(),
				tests: z.array(z.object({
					name:  z.string().min(1).describe('The exact text of one of the Task\'s named tests (for a standalone Small build: of a subject of the design\'s test strategy).'),
					cases: z.array(z.object({
						file:  z.string().min(1).describe('Repo-relative path of the tracked `.test.ts` file.'),
						title: z.string().min(1).describe('The test\'s title exactly as the test file declares it; matched at any depth of nesting.'),
					}).strict()).optional().describe('The test cases that carry this named test.'),
					reported: z.object({
						result:   z.enum(['pass', 'fail']),
						evidence: z.string().min(1).describe('Where the evidence is: a log path, a run id, a section of the build record.'),
					}).strict().optional().describe('Only for a `live` or `smoke` test the gate cannot run: the result you observed. Recorded as reported by the builder, not run by the gate.'),
				}).strict())
					.describe('Only for phase=validate. The mapping from the Task\'s named tests to the test cases that carry them. The daemon runs each mapped file itself, reads a result per case (pass / fail / skipped / not found) and writes them to the Story\'s test record (TESTS.md beside BUILD.md); a case that failed, was skipped or was not found fails the tests check. Omit it to reuse the mapping stored for the Task by an earlier validate turn; with neither, only a test name that begins with `<file>.test.ts:` can be run. A wrong mapping is refused with `invalid-test-mapping` and nothing is run. Ignored for a Trivial standalone build.')
					.optional(),
				// deliberately untyped: the daemon checks the whole value and refuses a bad one as invalid-design-deviation
				designDeviations: z.unknown()
					.describe('Only for phase=validate. OPTIONAL: a list of `{ artifactId, change }` entries (both strings) naming the design records of the same Epic this build deviated from, each with what changed. Each must be an existing record of that Epic, else the turn is refused with `invalid-design-deviation` and nothing is run. Recorded on the BUILD record (the last turn that names any wins); approving the BUILD flags each as drifted, naming the BUILD.')
					.optional(),
			},
		},
		async (rawArgs, extra) => forward('insrc_build_step', rawArgs, extra),
	);

	// -------------------------------------------------------------------
	// Retained design-review endpoint: stateless unavailable error.
 const designReviews=new DesignReviewConnections(options.review);
 const priorDesignClose=server.server.onclose;
 server.server.onclose=()=>{designReviews.close();priorDesignClose?.();};
 registerAndRecord('insrc_review_step',{
  title:'Review evolving design artifacts',
  description:'Design review functionality is being rewritten. This compatibility endpoint always returns an error without starting work.',
  inputSchema:DESIGN_REVIEW_INPUT,
 },async(args,extra)=>designReviews.call(args,detectClient(server.server.getClientVersion()?.name),extra.signal));

	// -------------------------------------------------------------------

	// -------------------------------------------------------------------
	// Retained code-review endpoint: stateless unavailable error.
	const reviews = new CodeReviewConnections(options.review);
	const priorClose = server.server.onclose;
	server.server.onclose = () => { reviews.close(); priorClose?.(); };
	registerAndRecord('insrc_code_review_step', {
	 title: 'Review committed task changes',
	 description: 'Code review functionality is being rewritten. This compatibility endpoint always returns an error without starting work.',
	 inputSchema: CODE_REVIEW_INPUT,
	}, async (args, extra) => reviews.call(args, detectClient(server.server.getClientVersion()?.name), extra.signal));

	// -------------------------------------------------------------------
	// insrc_security_review_step — sc3's dedicated security-review entry point
	// (Epic add-dedicated-security-reviews, s3/t6). A fresh request checks the
	// repo's graph-index freshness before anything runs, pausing with
	// {next:'confirm_wait', state, guidance} when stale; a resumed call
	// ({state, proceed}) either waits for a fresh index or runs degraded.
	// Routed ONLY to handleSecurityReviewStep, via the same step.call
	// forwarding every other live step tool uses.
	// -------------------------------------------------------------------
	registerAndRecord(
		'insrc_security_review_step',
		{
			title: 'Run a dedicated security review',
			description:
				'Runs a two-round, dependency-advisory-aware security review over the given ' +
				'targets. repoPath must be an absolute, already-registered repo (checked fresh ' +
				'on every call, including a resumed one -- never merely trusted from an earlier ' +
				'pause). phase=\'start\' with { repoPath, targets, epicHash?, storyId? } on a ' +
				'fresh request (epicHash/storyId as a pair, never just one). If the repo\'s graph ' +
				'index is stale for one or more targets, returns { next:\'confirm_wait\', state, ' +
				'guidance } before anything else runs -- ask the user whether to wait for a fresh ' +
				'index or run degraded, then call again with phase=\'start\', the same state, and ' +
				'{ proceed }. Either way the terminal reply is { next:\'done\', report, markdown, ' +
				'degraded } -- degraded:true on a proceed:false run, flagging that graph-grounded ' +
				'coverage may be stale.',
			inputSchema: {
				phase: z.literal('start').describe('The only phase this tool has.'),
				repoPath: z.string().describe('Only for a fresh request. Absolute path of the registered repo to review.').optional(),
				targets: z.object({ entries: z.array(z.object({ path: z.string() })) })
					.describe('Only for a fresh request. The files the review covers.').optional(),
				epicHash: z.string().describe('Only for a fresh request. Threaded unchanged into the persisted receipt.').optional(),
				storyId: z.string().describe('Only for a fresh request. Threaded unchanged into the persisted receipt.').optional(),
				state: z.string().describe('Only for a resumed call: the opaque continuation token from the confirm_wait reply.').optional(),
				proceed: z.boolean().describe('Only for a resumed call. true: wait for a fresh index before running. false: run degraded against the index as-is.').optional(),
			},
		},
		async (rawArgs, extra) => forward('insrc_security_review_step', rawArgs, extra),
	);

	// -------------------------------------------------------------------
	// insrc_triage — controller-driven size classifier + workflow-entry router.
	//
	// The framework's front door: every feature — big or small — is tracked,
	// but not every feature earns the full `define → epic → story → plan →
	// build` ladder. This tool sizes the request (YOU classify, grounded on
	// your own `insrc_analyze_step` passes) and routes it to the right start
	// stage: Epic → define; Feature → standalone LLD → plan → build; Small →
	// standalone LLD → build; Trivial → issue (a change) → build. Server maps size → route and
	// pre-fills the exact next call. See `docs/plans/feature-triage-router.md`.
	// -------------------------------------------------------------------
	registerAndRecord(
		'insrc_triage',
		{
			title: 'insrc triage (classify size → route workflow entry)',
			description:
				'Classify a feature request by SIZE and route it to the right workflow ' +
				'start stage, so every feature — big or small — is tracked without the ' +
				'smallest ones drowning in ceremony. Call this FIRST when asked to build ' +
				'a feature, instead of hand-picking `define` / `design.story` / `build`.\n\n' +
				'Tiers: Epic → `define` (full chain); Feature → standalone `design.story` ' +
				'(LLD) → plan → build; Small → standalone `design.story` → build; Trivial ' +
				'→ the `issue` stage as a change, then `build` (no LLD; the build runs under the ISSUE\'s hash). No tier starts at `build`.\n\n' +
				'Two-turn loop:\n' +
				'  1. phase=\'start\' with { focus, repo?, specHash? } (specHash: an approved SPEC to seed the routed stage). Server returns ' +
				'{ next: \'emit_classification\', prompt, schema, state }.\n' +
				'  2. GROUND the sizing on `insrc_analyze_step` passes (which modules/files ' +
				'it touches, caller counts, new-vs-reuse), emit a TriageResult JSON matching ' +
				'the schema, then phase=\'classify\' with result=<your JSON> + state. Server ' +
				'returns { next: \'done\', result, route, nextCall, summary } — `nextCall` is ' +
				'the exact pre-filled call to make next.\n\n' +
				'Preserve `state` verbatim between the two calls.',
			annotations: {
				readOnlyHint:   true,    // read-only: it routes, it writes nothing
				idempotentHint: true,
				openWorldHint:  false,
			},
			inputSchema: {
				phase: z.enum(['start', 'classify'])
					.describe('Which turn of the loop this call carries.'),
				focus: z.string()
					.describe('Only for phase=start. The feature request / scope statement to size.')
					.optional(),
				repo: z.string()
					.describe('Only for phase=start. Absolute repo path; falls back to INSRC_REPO env.')
					.optional(),
				specHash: z.string()
					.describe('Only for phase=start. The approved SPEC this request was brainstormed into. It must exist and be approved; it is forwarded into the routed design.story / define call so that stage is seeded from it.')
					.optional(),
				result: z.record(z.string(), z.unknown())
					.describe('Only for phase=classify. The TriageResult JSON your LLM emitted (matches the emit_classification schema).')
					.optional(),
				state: z.string()
					.describe('Opaque continuation token from phase=start. Required for phase=classify.')
					.optional(),
			},
		},
		async (rawArgs, extra) => forward('insrc_triage', rawArgs, extra),
	);

	// -------------------------------------------------------------------
	// insrc_workflow_run — async (start → poll → done), daemon-driven.
	//
	// The run executes DETACHED in the daemon: a `start` call returns a
	// runId immediately (no 5–20 min block), and the CONTROLLER polls for
	// new progress frames + the terminal result, RELAYING each batch to the
	// user between polls (the whole UX point), and can abort mid-run. This
	// mirrors insrc_workflow_step / insrc_review_step: the controller stays
	// in the loop instead of watching a single blocking stream. See
	// daemon/workflow-run-registry.ts for the server-side lifecycle.
	// -------------------------------------------------------------------
	registerAndRecord(
		'insrc_workflow_run',
		{
			title: 'insrc workflow (async start/poll, daemon-driven)',
			description:
				'Run a full workflow SERVER-SIDE in the daemon, ASYNC. The daemon ' +
				'drives every phase (decompose → steps → synthesize → review) via its ' +
				'configured LLM provider; a long run no longer blocks this call.\n\n' +
				'Loop: START → POLL* → done.\n\n' +
				'  1. START — call with { workflow, focus, params?, repo? } (no poll/abort). ' +
				'Returns { runId, next:\'poll\', guidance } IMMEDIATELY; the run is now ' +
				'executing detached.\n' +
				'  2. POLL — call with { poll: <runId>, cursor: <n> } repeatedly (start ' +
				'cursor at 0). Each returns { status, progress:[short lines], cursor:<next> }. ' +
				'RELAY each `progress` batch to the user, then poll again with the returned ' +
				'cursor to get only NEW frames. Space polls a few seconds apart.\n' +
				'  3. DONE — when status is \'done\' the response also carries { artifact, ' +
				'runId, model, review? }; when \'error\' it carries { error }; \'aborted\' ends ' +
				'the loop. Stop polling on any terminal status.\n\n' +
				'ABORT — call with { abort: <runId> } to cancel a run mid-flight ' +
				'(returns { aborted:true, runId }); the daemon run is really aborted.\n\n' +
				'Use this for a hands-off run you watch by polling. Use insrc_workflow_step ' +
				'instead when YOU want to drive each turn.\n\n' +
				'`repo` is the absolute path of a registered repo (default: the registered repo that contains the session workspace, sent explicitly); the daemon refuses a run without one.',
			annotations: {
				readOnlyHint:   false,   // the daemon writes an artifact to disk
				idempotentHint: false,
				openWorldHint:  false,
			},
			inputSchema: {
				workflow: z.enum(WORKFLOW_NAMES)
					.describe('START only. Which workflow to run (define / design.epic / design.story / plan / …).')
					.optional(),
				focus: z.string().min(1)
					.describe('START only. Natural-language framing of the ask.')
					.optional(),
				params: z.record(z.string(), z.unknown())
					.describe('START only. Workflow-specific params (epicSlug, storyId, …).')
					.optional(),
				repo: z.string()
					.describe('START only. Absolute path of a registered repo; defaults to the registered repo that contains the session workspace. The daemon refuses a run whose repo is missing or not registered.')
					.optional(),
				poll: z.string()
					.describe('POLL. A runId returned by a prior start call; fetches new progress + status.')
					.optional(),
				cursor: z.number().int().nonnegative()
					.describe('POLL. Cursor from the previous poll (start at 0); returns only frames after it.')
					.optional(),
				abort: z.string()
					.describe('ABORT. A runId to cancel mid-run.')
					.optional(),
			},
		},
		async (rawArgs) => {
			// Forward the invoking MCP client's identity so a config with NO
			// explicit shaperProvider falls back to that client's CLI family (the
			// daemon maps the identity to a family). Threaded into the START path
			// only; the global config still takes precedence downstream
			// (buildShaperProvider).
			const client = detectClient(server.server.getClientVersion()?.name);
			return handleWorkflowRun(rawArgs, {}, client);
		},
	);

	registerAndRecord(
		'insrc_workflow_approve',
		{
			title: 'insrc workflow approve (in-CLI, controller-driven gate)',
			description:
				'Approve a workflow artifact WITHOUT leaving this session — the in-CLI ' +
				'approval gate. Call this ONLY after you have PRESENTED the artifact ' +
				'summary to the user and they have said yes in chat (the human still ' +
				'authorizes; this just executes it). Approve a SINGLE artifact with ' +
				'`artifactPath`, or a BATCH with `epicHash` (every review-clean, still-' +
				'pending DEF/HLD/LLD/PLAN artifact under that epic). Exactly one of ' +
				'artifactPath | epicHash.\n\n' +
				'Approves the artifact in its lifecycle and ENFORCES the review rule: a DEF, HLD or LLD needs a ' +
				'review, and a BUILD record needs a code review of its Story, each done by the ' +
				'party that did NOT author the work; a blocking verdict also withholds. A ' +
				'withheld artifact comes back in `skipped[]` {path,reason}, never ' +
				'`approved[]` — relay both arrays to the user. An ISSUE, SPEC or PLAN needs no ' +
				'review. Approval only: it does NOT ' +
				'gh-push or commit (that stays with the TUI approve). Pass `overrideReview` ' +
				'to approve past a missing, same-party or blocking review with a recorded reason. Pass `defer` with a reason ' +
				'to approve a single ISSUE without starting its bugfix chain: the deferral is recorded on the approval, and ' +
				'insrc_workflow_resume starts the chain later. `defer` is refused with `epicHash`. `repo` falls back ' +
				'to the registered repo that contains the session workspace and is always sent to the daemon as an absolute path; the daemon ' +
				'refuses an approval whose repo is missing, not registered, or whose artifactPath is outside it. A relative `artifactPath` is ' +
				'taken relative to the repo.',
			annotations: {
				readOnlyHint:   false,   // approves the artifact in its lifecycle
				idempotentHint: true,    // re-approving an approved artifact changes nothing
				openWorldHint:  false,
			},
			inputSchema: {
				artifactPath: z.string()
					.describe('Single-artifact target: the .md/.json artifact path to approve. Exactly one of artifactPath | epicHash.')
					.optional(),
				epicHash: z.string()
					.describe('Batch target: approve every review-clean, still-pending artifact under this epic. Exactly one of artifactPath | epicHash.')
					.optional(),
				repo: z.string()
					.describe('Absolute path of a registered repo; defaults to the registered repo that contains the session workspace. The daemon refuses a call whose repo is missing or not registered.')
					.optional(),
				overrideReview: z.string()
					.describe('Optional review-override reason — approves past a HIGH/MED review block and records the reason on the artifact.')
					.optional(),
				defer: z.string()
					.describe('Optional deferral reason for a single ISSUE: approves it without starting its bugfix chain. Refused with epicHash or for any other kind.')
					.optional(),
			},
		},
		async (rawArgs) => handleWorkflowApprove(rawArgs),
	);

	registerAndRecord(
		'insrc_workflow_end',
		{
			title: 'insrc workflow end (withdraw or supersede an open record)',
			description:
				'End ONE open record (draft, pending-review or rejected) that will not proceed: `op: \'withdraw\'` with a ' +
				'`reason`, or `op: \'supersede\'` naming the replacing artifact id in `supersededBy`. The record stays ' +
				'readable and says why it ended; nothing follows (no approval, commit or chain advance). Call this ONLY ' +
				'after insrc_present has opened the record and the user gave an explicit in-chat yes naming this end. ' +
				'REQUIRED: `expectedHeadHash`, the record\'s entry in insrc_present\'s `headDigests` answer (an open Epic or ' +
				'Story unit record: its `endableDigests` entry); the daemon ' +
				'refuses if the record changed since it was shown. Refusals come back as `{ error, detail, ... }`: ' +
				'`confirmation-required`, `head-changed` (with `currentHeadHash`), `not-endable` (with `currentStatus`), ' +
				'`replacement-not-found` or `invalid-request`. `repo` falls back to the registered repo that contains the ' +
				'session workspace. A relative `artifactPath` is taken relative to the repo; a bare artifact id is accepted.',
			annotations: {
				readOnlyHint:   false,   // ends the record in its lifecycle
				idempotentHint: true,    // a second end of an ended record is refused not-endable
				openWorldHint:  false,
			},
			inputSchema: {
				artifactPath: z.string().min(1)
					.describe('The record to end: an artifact id, or its .md/.json path.'),
				op: z.enum(['withdraw', 'supersede'])
					.describe('withdraw (needs reason) or supersede (needs supersededBy).'),
				reason: z.string()
					.describe('Why the record ends. Required for withdraw; recorded in the change log.')
					.optional(),
				supersededBy: z.string()
					.describe('For supersede: the artifact id of the record that replaces this one.')
					.optional(),
				expectedHeadHash: z.string().min(1)
					.describe('REQUIRED: the headDigests entry insrc_present returned for this record.'),
				repo: z.string()
					.describe('Absolute path of a registered repo; defaults to the registered repo that contains the session workspace.')
					.optional(),
			},
		},
		async (rawArgs) => handleInsrcWorkflowEnd(rawArgs),
	);

	registerAndRecord(
		'insrc_workflow_resume',
		{
			title: 'insrc workflow resume (start a deferred ISSUE\'s bugfix chain)',
			description:
				'Resume ONE approved ISSUE whose approval was deferred: clears the deferral and starts the bugfix chain ' +
				'its approval skipped, returning the advance\'s `followOn` and, when admitted, the `nextCall` to drive. ' +
				'Call this ONLY after insrc_present has opened the deferred ISSUE and the user gave an explicit in-chat yes ' +
				'to resume it. REQUIRED: `expectedHeadHash`, the ISSUE\'s entry in insrc_present\'s `headDigests` answer. ' +
				'Refusals come back as `{ error, detail, ... }`: `confirmation-required`, `head-changed`, `not-deferred` ' +
				'(not a deferred approved ISSUE, or already resumed) or `invalid-request`. An advance failure after the ' +
				'deferral is cleared is reported in `followOn` (ok:false); the deferral stays cleared. `repo` falls back ' +
				'to the registered repo that contains the session workspace.',
			annotations: {
				readOnlyHint:   false,   // clears the deferral and runs the bugfix advance
				idempotentHint: true,    // a second resume is refused not-deferred
				openWorldHint:  false,
			},
			inputSchema: {
				artifactPath: z.string().min(1)
					.describe('The deferred ISSUE: an artifact id, or its .md/.json path.'),
				expectedHeadHash: z.string().min(1)
					.describe('REQUIRED: the headDigests entry insrc_present returned for this ISSUE.'),
				repo: z.string()
					.describe('Absolute path of a registered repo; defaults to the registered repo that contains the session workspace.')
					.optional(),
			},
		},
		async (rawArgs) => handleInsrcWorkflowResume(rawArgs),
	);

	registerAndRecord(
		'insrc_workflow_revise',
		{
			title: 'insrc workflow revise (revise an authored record back to draft)',
			description:
				'Revise ONE authored record (Define, HLD, LLD, PLAN, ISSUE, extension or spec) with its complete new ' +
				'`body` (and optionally `citations`) and a `reason`. The body is checked as the stage that writes the ' +
				'kind checks it; the record returns to draft with a new revision, the reason goes in its change log, and ' +
				'its page is re-rendered. It NEVER approves: the revised record needs insrc_present and the user\'s yes ' +
				'again, then insrc_workflow_approve. Call this ONLY after insrc_present has opened the record and the user ' +
				'gave an explicit in-chat yes naming this revision. REQUIRED: `expectedHeadHash`, the record\'s entry in ' +
				'insrc_present\'s `headDigests` answer (a draft) or `revisionDigests` answer (an approved record). Refusals come back as `{ error, detail, ... }`: ' +
				'`confirmation-required`, `head-changed` (with `currentHeadHash`), `not-revisable` (a generated kind, or ' +
				'an ended, completed or signoff-held record), `invalid-body`, `integrity` (repair with ' +
				'insrc_workflow_correct first), `no-change` or `invalid-request`; `page-render-failed` means the revision ' +
				'was stored but its page is stale. `repo` falls back to the registered repo that contains the session ' +
				'workspace. A relative `artifactPath` is taken relative to the repo; a bare artifact id is accepted.',
			annotations: {
				readOnlyHint:   false,   // writes a new draft revision
				idempotentHint: false,   // a second identical revise is refused no-change, a different one writes again
				openWorldHint:  false,
			},
			inputSchema: {
				artifactPath: z.string().min(1)
					.describe('The record to revise: an artifact id, or its .md/.json path.'),
				body: z.record(z.string(), z.unknown())
					.describe('The record\'s complete new body (not a patch).'),
				citations: z.array(z.unknown())
					.describe('Optional complete new citations; the current ones are kept when omitted.')
					.optional(),
				reason: z.string().min(1)
					.describe('Why the record is revised; recorded in its change log.'),
				expectedHeadHash: z.string().min(1)
					.describe('REQUIRED: the headDigests entry insrc_present returned for this record.'),
				repo: z.string()
					.describe('Absolute path of a registered repo; defaults to the registered repo that contains the session workspace.')
					.optional(),
			},
		},
		async (rawArgs) => handleInsrcWorkflowRevise(rawArgs),
	);

	registerAndRecord(
		'insrc_workflow_ack_drift',
		{
			title: 'insrc workflow ack drift (accept a design record\'s drift with a reason)',
			description:
				'Clear ONE design record\'s drift flag with a `reason`, when a later approved amendment, build deviation or ' +
				'bugfix changed what the record says and the user accepts the record as it stands. The record\'s status and ' +
				'content do not change; the reason and the actor go in its change log. To bring the record up to date ' +
				'instead, revise it with insrc_workflow_revise (which also clears the flag). Call this ONLY after ' +
				'insrc_present has opened the record and the user gave an explicit in-chat yes naming this acknowledgement. ' +
				'insrc_present reports each flagged name in its `drift` map. REQUIRED: `expectedHeadHash`, the record\'s ' +
				'entry in insrc_present\'s `headDigests` (a pending record), `revisionDigests` (an approved record) or ' +
				'`driftDigests` (a completed record) answer. Refusals come back as `{ error, detail, ... }`: ' +
				'`confirmation-required`, `head-changed` (with `currentHeadHash`), `not-flagged` or `invalid-request`. `repo` ' +
				'falls back to the registered repo that contains the session workspace. A relative `artifactPath` is taken ' +
				'relative to the repo; a bare artifact id is accepted.',
			annotations: {
				readOnlyHint:   false,   // clears the flag and logs the acknowledgement
				idempotentHint: false,   // a second acknowledgement is refused not-flagged
				openWorldHint:  false,
			},
			inputSchema: {
				artifactPath: z.string().min(1)
					.describe('The flagged record: an artifact id, or its .md/.json path.'),
				reason: z.string()
					.describe('REQUIRED: why the drift is accepted; recorded on the acknowledgement.'),
				expectedHeadHash: z.string()
					.describe('REQUIRED: the headDigests, revisionDigests or driftDigests entry insrc_present returned for this record.'),
				repo: z.string()
					.describe('Absolute path of a registered repo; defaults to the registered repo that contains the session workspace.')
					.optional(),
			},
		},
		async (rawArgs) => handleInsrcWorkflowAckDrift(rawArgs),
	);

	registerAndRecord(
		'insrc_definition_note',
		{
			title: 'insrc definition note (propose rewording or retiring a Define constraint or criterion)',
			description:
				'Propose ONE definition note for an APPROVED Epic definition: reword (`effect: {kind:\'replaced\', text}`) or ' +
				'retire (`effect: {kind:\'retired\'}`) one constraint (`target: {kind:\'constraint\', constraintId, storyId?}`) ' +
				'or one Story acceptance criterion (`target: {kind:\'criterion\', storyId, criterionId}`), with a `reason`. ' +
				'The stored definition text never changes; the note is shown beside the item wherever the definition is read. ' +
				'Proposing NEVER approves: it writes one PENDING amendment and returns its `amendmentId`. To take effect the ' +
				'note must be declared with insrc_present and approved with insrc_workflow_approve on the user\'s explicit ' +
				'in-chat yes for that amendment, like any other amendment. A note changes no HLD and flags no design record. ' +
				'Refusals come back as `{ error, detail }`: `definition-not-approved` (no approved, unchanged definition for ' +
				'that Epic), `definition-target-absent` (the detail names the missing id) or `invalid-definition-note`. ' +
				'`decidingRecord` optionally names the artifact id whose decision the note records. `repo` falls back to the ' +
				'registered repo that contains the session workspace.',
			annotations: {
				readOnlyHint:   false,   // writes one pending AMD
				idempotentHint: false,   // each call proposes a new note
				openWorldHint:  false,
			},
			inputSchema: {
				epicHash: z.string().min(1)
					.describe('The Epic whose approved definition the note qualifies.'),
				target: z.object({
					kind:         z.enum(['constraint', 'criterion']),
					constraintId: z.string().optional(),
					storyId:      z.string().optional(),
					criterionId:  z.string().optional(),
				}).describe('The item: {kind:\'constraint\', constraintId, storyId? (for a Story-local constraint)} or {kind:\'criterion\', storyId, criterionId}.'),
				effect: z.object({
					kind: z.enum(['replaced', 'retired']),
					text: z.string().optional(),
				}).describe('{kind:\'replaced\', text} rewords the item; {kind:\'retired\'} retires it.'),
				reason: z.string()
					.describe('REQUIRED: why the item is reworded or retired; shown with the note.'),
				decidingRecord: z.string()
					.describe('Optional artifact id of the record whose decision this note carries out.')
					.optional(),
				repo: z.string()
					.describe('Absolute path of a registered repo; defaults to the registered repo that contains the session workspace.')
					.optional(),
			},
		},
		async (rawArgs) => handleInsrcDefinitionNote(rawArgs),
	);

	registerAndRecord(
		'insrc_workflow_correct',
		{
			title: 'insrc workflow correct (repair a hash-mismatched artifact)',
			description:
				'Repair ONE lifecycle-managed artifact whose stored revision.contentHash no longer matches ' +
				'its real current content (a hash-mismatch: the artifact was hand-edited, or otherwise ' +
				'written outside the governed write path, after approval) -- the "a person has to resolve ' +
				'it" gap insrc_workflow_approve itself cannot pass, even with overrideReview, by design. ' +
				'Call this ONLY after you have called insrc_present to declare and open the artifact (its ' +
				'current content, and what the correction will do) for the user, and they have given an ' +
				'explicit in-chat yes NAMING this specific correction (the same present-ask-approve ' +
				'discipline insrc_workflow_approve itself requires) -- this tool does not call insrc_present, ' +
				'prompt, or verify that on its own.\n\n' +
				'Refuses rather than guessing: when the artifact has no real hash-mismatch (nothing to ' +
				'correct), when its conflict is a DIFFERENT reason (e.g. head-ahead-of-log -- already handled ' +
				'by the existing adoption path on the artifact\'s next ordinary approve/review/complete, not ' +
				'what this tool is for), when the artifact does not exist, or when its current status is not ' +
				'eligible (e.g. a terminal status such as withdrawn/superseded/completed). On success, the ' +
				'approving actor and the real apply-time are recorded as first-class fields on a new ' +
				'ChangeLogEntry (operation: \'correct\') through the SAME History/sidecar mechanism every ' +
				'other lifecycle operation already uses -- the correction itself is auditable, never a silent, ' +
				'untracked fix. Does NOT change the artifact\'s own body/description: it corrects the stored ' +
				'hash to match whatever content is ALREADY there; the human approving it is vouching for that ' +
				'content, not for a reviewed diff. `repo` falls back to the registered repo that contains the ' +
				'session workspace and is always sent to the daemon as an absolute path; the daemon refuses a ' +
				'call whose repo is missing, not registered, or whose artifactPath is outside it. A relative ' +
				'`artifactPath` is taken relative to the repo.\n\n' +
				'REQUIRED: `expectedHeadHash`, the `headHash` insrc_present\'s fallback (for a name its own ' +
					'pending list does not recognize) returned for this artifact -- it binds this call back to ' +
					'the EXACT content the user was shown, refusing outright if anything changed since, even if ' +
					'the artifact is still (a different) hash-mismatch. There is no legitimate call without a ' +
					'prior insrc_present read to take it from; omitting it refuses outright (code review round 8 ' +
					'finding 1 -- an optional digest meant nothing forced a caller to actually bind the write to ' +
					'what the user was shown).',
			annotations: {
				readOnlyHint:   false,   // writes a new revision/ChangeLogEntry when it corrects
				idempotentHint: true,    // a second call against an already-corrected artifact refuses (nothing to correct)
				openWorldHint:  false,
			},
			inputSchema: {
				artifactPath: z.string().min(1)
					.describe('The .md/.json artifact path to correct (same convention as insrc_workflow_approve).'),
				repo: z.string()
					.describe('Absolute path of a registered repo; defaults to the registered repo that contains the session workspace. The daemon refuses a call whose repo is missing or not registered.')
					.optional(),
				note: z.string().min(1)
					.describe('The human\'s own stated reason for the correction, recorded verbatim as the new ChangeLogEntry\'s outcome.summary.')
					.optional(),
				expectedHeadHash: z.string().min(1)
					.describe('REQUIRED: the headHash insrc_present\'s correction fallback returned for this artifact. Binds this call back to that exact preview; refused if the content has since changed, or if this is omitted entirely (code review round 8 finding 1).'),
			},
		},
		async (rawArgs) => handleWorkflowCorrect(rawArgs),
	);

	registerAndRecord(
		'insrc_present',
		{
			title: 'insrc present (declare the documents a turn shows for review)',
			description:
				'Declare the documents you are asking the user to review, BEFORE you ask them ' +
				'to approve: the chat opens exactly the documents named here in its review pane. ' +
				'Pass one to twenty artifact ids (for example `LLD-<hash>-s1`) or repo-relative ' +
				'document paths. The answer lists which names are `presented` (pending approval ' +
				'and openable) and which are `notPending` (misspelt, already approved, with no ' +
				'document file yet, or a path that matches more than one document), so you can ' +
				'correct a mistake at once. A name resolved only through the correction fallback (a TASK, ' +
				'or an already-approved head with a genuine hash-mismatch) also returns a `correctionDigests` ' +
				'map of that name to a `headHash`, and a `correctionContent` map of that name to its ' +
				'`description`/`body`/`citations` -- the SAME read the digest was computed from. For a ' +
				'correction, build the summary you present to the user FROM THIS content, not from the ' +
				'VS Code review pane (which may be a separately-timed read): the user\'s in-chat yes is the ' +
				'actual approval, so it must be a yes to exactly what `correctionContent` shows. Pass the ' +
				'matching `headHash` as insrc_workflow_correct\'s own `expectedHeadHash` to bind that later ' +
				'call back to exactly this preview. A CLI host declares itself via `invoker` ' +
				'(`cli-claude` | `cli-codex` | `cli-vibe`) and its `mode` (`desktop` | `remote`); the ' +
				'answer then also carries an additive `documents[]` -- one record per declared name ' +
				'with its status and a `presentationHint` the presenting agent MUST follow: `browser` ' +
				'(open the file in the detected default browser; for Markdown in desktop mode, ' +
				'suggest a Markdown-viewer browser extension for that browser), `conversation` (show ' +
				'the complete document in bounded sections in the chat -- the terminal\'s native ' +
				'markdown is the viewer), or `path-only` (print the full absolute path; no handler ' +
				'matched). Presentation is host-owned: this tool resolves the hint, it never opens, ' +
				'renders or approves anything itself. ' +
				'A name that is an APPROVED record insrc_workflow_revise ' +
				'accepts is listed in `revisable` instead (never in `presented`: it is not up for approval), ' +
				'with a `revisionDigests` map (its `headHash`, insrc_workflow_revise\'s `expectedHeadHash`) and a ' +
				'`revisionContent` map (`artifactId`, `status`, `description`, `body`, `citations`, the same read ' +
				'the digest covers); build the summary of a proposed revision from that content. ' +
				'A name whose record carries a drift flag (a later approved amendment, build deviation or bugfix changed what ' +
				'it says) is also in a `drift` map: its `causedBy` (`artifactId`, `kind`, `revision`), `since` and, when given, ' +
				'`quote` (what changed). A flagged COMPLETED record is listed in `acknowledgeable`, with a `driftDigests` map ' +
				'(insrc_workflow_ack_drift\'s `expectedHeadHash`); it can be acknowledged, never revised or approved. ' +
				'An open Epic or Story unit record (draft, pending-review or rejected; it has no document) named explicitly is ' +
				'listed in `endable`, with an `endableDigests` map (insrc_workflow_end\'s `expectedHeadHash`) and an ' +
				'`endableContent` map (`artifactId`, `status`, `description`); it can be ended, never approved. ' +
				'Changes nothing and approves nothing. `repo` falls back ' +
				'to the session workspace / INSRC_REPO.',
			annotations: {
				readOnlyHint:   true,
				idempotentHint: true,
				openWorldHint:  false,
			},
			inputSchema: {
				documents: z.array(z.string().min(1))
					.min(1)
					.max(PRESENT_MAX_DOCUMENTS)
					.describe('One to twenty artifact ids or repo-relative document paths the user is asked to review.'),
				invoker: z.enum(PRESENT_INVOKERS)
					.optional()
					.describe("Who is presenting: 'vscode' | 'jetbrains' (the IDE review pane) or 'cli-claude' | 'cli-codex' | 'cli-vibe'. Declare it to receive the additive `documents[]` per-name records with a presentationHint; omit it (IDE-pane turns) for today's answer. Presentation guidance only — never authorization."),
				mode: z.enum(PRESENT_MODES)
					.optional()
					.describe("The presenting environment: 'desktop' (a GUI browser can open) or 'remote' (an interactive terminal without one, e.g. SSH). Pairs with `invoker` to pick each document's presentationHint (browser / conversation / path-only)."),
				repo: z.string()
					.describe('Absolute repo path; falls back to the session workspace / INSRC_REPO.')
					.optional(),
			},
		},
		async (rawArgs) => handleInsrcPresent(rawArgs),
	);

	// -------------------------------------------------------------------
	// insrc_docgen -- the assistant-facing surface for docgen (s6). The
	// third surface alongside the daemon tool (docgen_generate) + the IPC
	// method (docgen.generate/.list), all enumerating the ONE registry (k4).
	// The read happens inside the daemon; this tool only forwards + returns
	// the finished self-contained document / outcome (k2/ac2).
	// -------------------------------------------------------------------
	registerAndRecord(
		'insrc_docgen',
		{
			title: 'insrc docgen (generate a self-contained code document)',
			description:
				'Generate a self-contained, offline HTML developer document from the ' +
				'indexed code graph (diagram inlined, zoom/pan, no network). Read-only; ' +
				'the graph is read INSIDE the daemon and only the finished document ' +
				'crosses back.\n\n' +
				'`docType` is a registered document type — e.g. type-structure (class/' +
				'inheritance), component-dependency (module topology), call-sequence (a ' +
				'flow from an entry-point `symbol`), or narrative (a `base` diagram + an ' +
				'LLM answer to `question`). Enumerate the authoritative current set + ' +
				'each type\'s inputs via the daemon docgen.list surface rather than ' +
				'assuming this list.\n\n' +
				'Per-type scope fields: `path` (subtree), `symbol` (call-sequence entry ' +
				'point), `base` + `question` (narrative), `maxDepth` (traversal cap). ' +
				'`repo` falls back to the session workspace / INSRC_REPO and must be ' +
				'registered + finished indexing (else source-not-ready).',
			annotations: {
				readOnlyHint:   true,
				idempotentHint: false,   // regeneration can differ if the index advanced
				openWorldHint:  false,   // scope is the indexed repo, not the open web
			},
			inputSchema: {
				docType: z.string().min(1)
					.describe('Registered docgen document type (enumerate the current set via docgen.list).'),
				repo: z.string()
					.describe('Absolute repo path; falls back to the session workspace / INSRC_REPO. Must be registered + indexed.')
					.optional(),
				path: z.string()
					.describe('Repo-relative subtree to scope the document (type-structure / component-dependency).')
					.optional(),
				symbol: z.string()
					.describe('Entry-point symbol (required for call-sequence).')
					.optional(),
				base: z.string()
					.describe('Base diagram for a narrative doc: call-sequence | component-dependency.')
					.optional(),
				question: z.string()
					.describe('The question a narrative document should answer (required for narrative).')
					.optional(),
				maxDepth: z.number().int().positive()
					.describe('Traversal depth cap (call-sequence / narrative-over-call-sequence).')
					.optional(),
			},
		},
		async (rawArgs) => handleDocgen(rawArgs as Parameters<typeof handleDocgen>[0]),
	);

	// insrc_guide (sc2) — read-only per-workflow guidance retrieval. Thin wrapper
	// forwarding to the daemon guide.get/guide.list IPC (the daemon reads the
	// canonical steering asset). Phaseless, so it also lands in the insrc_schema
	// registry below. No direct file/DB access here — the daemon owns content.
	registerAndRecord(
		'insrc_guide',
		{
			title: 'insrc guide (fetch one workflow\'s full guidance)',
			description:
				'Read-only: return the full step-by-step guidance for a specific insrc ' +
				'workflow, on demand, sourced from the canonical steering content the ' +
				'daemon ships (so it reflects the single source with no per-repo copy).\n\n' +
				'Call it BEFORE running a workflow whose detailed procedure you need, ' +
				'instead of relying on the injected skeleton. Omit / mistype `workflow` ' +
				'to get { error, validWorkflows } (a structured list, never thrown).',
			annotations: {
				readOnlyHint:   true,
				idempotentHint: true,    // pure read of the canonical steering content
				openWorldHint:  false,   // scope is the daemon's own steering asset
			},
			inputSchema: GUIDE_INPUT,
		},
		async (rawArgs) => {
			const r = await handleInsrcGuide(rawArgs as InsrcGuideInput);
			const content = r.content.map((c) => ({ type: 'text' as const, text: c.text }));
			return r.isError ? { content, isError: true } : { content };
		},
	);

	// insrc_schema (sc1) — read-only shape lookup over the side-registry the
	// recorder above populated. Registered last so its own self-entry is
	// recorded too (the tool is introspectable about itself, which the S003
	// steering self-entry relies on). Slices `schemaRecords` — no I/O, no
	// mutation (k5); every miss returns a structured value, never throws (k3).
	registerAndRecord(
		'insrc_schema',
		{
			title: 'insrc schema (look up an insrc_* tool\'s input contract)',
			description:
				'Read-only: return the authoritative input contract (JSON Schema) for a ' +
				'specific insrc_* tool — for a multi-turn tool, the specific `phase` you are ' +
				'about to call. The schema is sliced from the tool\'s OWN registered shape, so ' +
				'it can never drift from what the tool enforces.\n\n' +
				'Call it BEFORE constructing a call whose shape you are unsure of, instead of ' +
				'guessing fields. Misses are structured, never thrown: omit / mistype `tool` to ' +
				'get { error, validTools }; omit / mistype `phase` on a multi-turn tool to get ' +
				'{ error, validPhases }. A phaseless tool ignores a spurious `phase`.',
			annotations: {
				readOnlyHint:   true,
				idempotentHint: true,    // pure lookup over the registered shapes
				openWorldHint:  false,   // scope is this server's own registered tools
			},
			inputSchema: SCHEMA_INPUT,
		},
		async (rawArgs) => {
			const result = handleInsrcSchema(rawArgs as InsrcSchemaInput, schemaRecords);
			return { content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }] };
		},
	);

	return { server, schemaRegistry: schemaRecords };
}

/** Assemble the insrc-mcp server (the sc1 registry stays internal here). */
export function buildInsrcMcpServer(): McpServer {
	return buildInsrcMcpServerWithRegistry().server;
}

// ---------------------------------------------------------------------------
// insrc_workflow_approve dispatch — in-CLI controller-driven approval.
// ---------------------------------------------------------------------------

export interface WorkflowApproveArgs {
	readonly artifactPath?:  string | undefined;
	readonly epicHash?:      string | undefined;
	readonly repo?:          string | undefined;
	readonly overrideReview?: string | undefined;
	/** A deferral reason: approve a single ISSUE without starting its bugfix chain (Story e1bfe4a4e63b6e95/s1). */
	readonly defer?:          string | undefined;
}

/** Normalize the flat tool input to exactly-one-of target, resolve the repo,
 *  and forward to the daemon `workflow.approve` IPC. Holds no approval logic. */
export interface WorkflowApproveDeps extends UnaryRpcDeps {
	/** Test seam: the repo resolver (default: the session-aware resolveRepoPath). */
	readonly resolveRepo?: ((explicit: string | undefined) => Promise<string | undefined>) | undefined;
}

export async function handleWorkflowApprove(
	args: WorkflowApproveArgs,
	deps: WorkflowApproveDeps = {},
): Promise<{ content: { type: 'text'; text: string }[]; isError?: boolean }> {
	const err = (msg: string): { content: { type: 'text'; text: string }[]; isError: boolean } =>
		({ content: [{ type: 'text', text: msg }], isError: true });

	const hasPath = typeof args.artifactPath === 'string' && args.artifactPath.length > 0;
	const hasEpic = typeof args.epicHash === 'string' && args.epicHash.length > 0;
	if (hasPath === hasEpic) {   // neither, or both
		return err('insrc_workflow_approve: exactly one of `artifactPath` or `epicHash` is required.');
	}
	if (args.defer !== undefined && hasEpic) {
		return err('insrc_workflow_approve: `defer` applies only to a single ISSUE `artifactPath`, never to an `epicHash` batch.');
	}
	if (args.defer !== undefined && args.defer.trim().length === 0) {
		return err('insrc_workflow_approve: `defer` needs a non-blank reason.');
	}
	// The daemon is always told an absolute repo and an absolute path: it never resolves either against its own directory or environment.
	const repo = await (deps.resolveRepo ?? resolveRepoPath)(args.repo);
	if (repo === undefined || !isAbsolute(repo)) {
		return err('insrc_workflow_approve: no absolute repo (pass `repo` as an absolute path of a registered repository, or run in a registered repo).');
	}
	const refusal = repoSchemaRefusal(repo);
	if (refusal !== undefined) return err(`insrc_workflow_approve: ${refusal}`);
	try {
		const result = await approveWorkflow({
			repo,
			...(hasPath ? { artifactPath: isAbsolute(args.artifactPath!) ? args.artifactPath! : join(repo, args.artifactPath!) } : {}),
			...(hasEpic ? { epicHash: args.epicHash } : {}),
			...(args.overrideReview !== undefined ? { overrideReview: args.overrideReview } : {}),
			...(args.defer !== undefined ? { defer: args.defer } : {}),
		}, deps);
		return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
	} catch (e) {
		return err(`insrc_workflow_approve: ${e instanceof Error ? e.message : String(e)}`);
	}
}

// ---------------------------------------------------------------------------
// insrc_workflow_correct dispatch — in-CLI controller-driven hash-mismatch repair.
// ---------------------------------------------------------------------------

export interface WorkflowCorrectArgs {
	readonly artifactPath: string;
	readonly repo?:        string | undefined;
	readonly note?:        string | undefined;
	/** REQUIRED: the headHash insrc_present's correction fallback (workflow.correctionPresentable) returned
	 *  for this artifact when you declared and opened it. Binds this call to that exact preview -- refused
	 *  if the content has since changed, even if it is still (a different) hash-mismatch, or if this is
	 *  missing entirely (code review round 8 finding 1: an optional digest meant nothing forced a caller
	 *  to actually bind the write to what the user was shown). */
	readonly expectedHeadHash: string;
}

/** Resolve the repo, resolve `artifactPath` against it, and forward to the daemon
 *  `workflow.correct` IPC. Holds no correction logic. */
export interface WorkflowCorrectDeps extends UnaryRpcDeps {
	/** Test seam: the repo resolver (default: the session-aware resolveRepoPath). */
	readonly resolveRepo?: ((explicit: string | undefined) => Promise<string | undefined>) | undefined;
}

export async function handleWorkflowCorrect(
	args: WorkflowCorrectArgs,
	deps: WorkflowCorrectDeps = {},
): Promise<{ content: { type: 'text'; text: string }[]; isError?: boolean }> {
	const err = (msg: string): { content: { type: 'text'; text: string }[]; isError: boolean } =>
		({ content: [{ type: 'text', text: msg }], isError: true });

	if (typeof args.artifactPath !== 'string' || args.artifactPath.length === 0) {
		return err('insrc_workflow_correct: `artifactPath` is required.');
	}
	// Code review round 8 finding 1: REQUIRED, not merely forwarded when given -- an omitted digest meant
	// nothing downstream ever checked that this call binds to a real preview the user was actually shown.
	if (typeof args.expectedHeadHash !== 'string' || args.expectedHeadHash.length === 0) {
		return err('insrc_workflow_correct: `expectedHeadHash` is required -- call insrc_present first and pass the headHash it returned for this artifact.');
	}
	// The daemon is always told an absolute repo and an absolute path: it never resolves either against its own directory or environment.
	const repo = await (deps.resolveRepo ?? resolveRepoPath)(args.repo);
	if (repo === undefined || !isAbsolute(repo)) {
		return err('insrc_workflow_correct: no absolute repo (pass `repo` as an absolute path of a registered repository, or run in a registered repo).');
	}
	const refusal = repoSchemaRefusal(repo);
	if (refusal !== undefined) return err(`insrc_workflow_correct: ${refusal}`);
	try {
		const result = await correctWorkflow({
			repo,
			artifactPath: isAbsolute(args.artifactPath) ? args.artifactPath : join(repo, args.artifactPath),
			...(args.note !== undefined ? { note: args.note } : {}),
			expectedHeadHash: args.expectedHeadHash,
		}, deps);
		return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
	} catch (e) {
		return err(`insrc_workflow_correct: ${e instanceof Error ? e.message : String(e)}`);
	}
}

// ---------------------------------------------------------------------------
// insrc_workflow_end / insrc_workflow_resume dispatch (Story e1bfe4a4e63b6e95/s1).
// ---------------------------------------------------------------------------

export interface WorkflowEndArgs {
	readonly artifactPath:      string;
	readonly op:                'withdraw' | 'supersede';
	readonly reason?:           string | undefined;
	readonly supersededBy?:     string | undefined;
	readonly expectedHeadHash?: string | undefined;
	readonly repo?:             string | undefined;
}

export interface WorkflowResumeArgs {
	readonly artifactPath:      string;
	readonly expectedHeadHash?: string | undefined;
	readonly repo?:             string | undefined;
}

export interface WorkflowEndDeps extends UnaryRpcDeps {
	/** Test seam: the repo resolver (default: the session-aware resolveRepoPath). */
	readonly resolveRepo?: ((explicit: string | undefined) => Promise<string | undefined>) | undefined;
}

type ToolEnvelope = { content: { type: 'text'; text: string }[]; isError?: boolean };

/** Resolve the repo and target shared by both tools; refuse before any daemon call when the digest or repo is missing. */
async function endTarget(tool: string, args: { artifactPath?: unknown; expectedHeadHash?: unknown; repo?: string | undefined }, deps: WorkflowEndDeps): Promise<{ repo: string; artifactPath: string; expectedHeadHash: string } | ToolEnvelope> {
	const err = (msg: string): ToolEnvelope => ({ content: [{ type: 'text', text: `${tool}: ${msg}` }], isError: true });
	if (typeof args.artifactPath !== 'string' || args.artifactPath.length === 0) return err('`artifactPath` is required.');
	if (typeof args.expectedHeadHash !== 'string' || args.expectedHeadHash.length === 0) {
		return err('`expectedHeadHash` is required -- call insrc_present first and pass the headDigests entry it returned for this record.');
	}
	const repo = await (deps.resolveRepo ?? resolveRepoPath)(args.repo);
	if (repo === undefined || !isAbsolute(repo)) {
		return err('no absolute repo (pass `repo` as an absolute path of a registered repository, or run in a registered repo).');
	}
	const refusal = repoSchemaRefusal(repo);
	if (refusal !== undefined) return err(refusal);
	// A bare artifact id becomes its record's head path in the repo: the daemon's repo gate treats artifactPath as a path inside the
	// repo, so a bare id would be joined to the repo and no longer read as an id. A path is made absolute against the repo.
	const target = ArtifactIds.parse(args.artifactPath) !== undefined ? join(repo, '.insrc', 'artifacts', `${args.artifactPath}.json`)
		: isAbsolute(args.artifactPath) ? args.artifactPath : join(repo, args.artifactPath);
	return { repo, artifactPath: target, expectedHeadHash: args.expectedHeadHash };
}

/** Relay the daemon's answer verbatim; a structured refusal (`{ error }`) is marked as an error result. */
function relay(result: Record<string, unknown>): ToolEnvelope {
	return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }], ...(typeof result['error'] === 'string' ? { isError: true } : {}) };
}

export async function handleInsrcWorkflowEnd(args: WorkflowEndArgs, deps: WorkflowEndDeps = {}): Promise<ToolEnvelope> {
	const target = await endTarget('insrc_workflow_end', args, deps);
	if ('content' in target) return target;
	try {
		return relay(await endWorkflowRecord({
			...target,
			op: args.op,
			...(args.reason !== undefined ? { reason: args.reason } : {}),
			...(args.supersededBy !== undefined ? { supersededBy: args.supersededBy } : {}),
		}, deps));
	} catch (e) {
		return { content: [{ type: 'text', text: `insrc_workflow_end: ${e instanceof Error ? e.message : String(e)}` }], isError: true };
	}
}

export interface WorkflowReviseArgs {
	readonly artifactPath:      string;
	readonly expectedHeadHash?: string | undefined;
	readonly body?:             unknown;
	readonly citations?:        unknown;
	readonly reason?:           string | undefined;
	readonly repo?:             string | undefined;
}

/** insrc_workflow_revise (Story e1bfe4a4e63b6e95/s2): the record's whole new body back to draft, bound like insrc_workflow_end. */
export async function handleInsrcWorkflowRevise(args: WorkflowReviseArgs, deps: WorkflowEndDeps = {}): Promise<ToolEnvelope> {
	const err = (msg: string): ToolEnvelope => ({ content: [{ type: 'text', text: `insrc_workflow_revise: ${msg}` }], isError: true });
	if (typeof args.body !== 'object' || args.body === null || Array.isArray(args.body)) return err('`body` is required: the record\'s complete new body, an object.');
	if (args.citations !== undefined && !Array.isArray(args.citations)) return err('`citations` must be an array when given.');
	if (typeof args.reason !== 'string' || args.reason.trim().length === 0) return err('`reason` is required: why the record is revised (recorded in its change log).');
	const target = await endTarget('insrc_workflow_revise', args, deps);
	if ('content' in target) return target;
	try {
		return relay(await reviseWorkflowRecord({
			...target,
			body: args.body as Record<string, unknown>,
			...(Array.isArray(args.citations) ? { citations: args.citations as unknown[] } : {}),
			reason: args.reason,
		}, deps));
	} catch (e) {
		return err(e instanceof Error ? e.message : String(e));
	}
}

export interface WorkflowAckDriftArgs {
	readonly artifactPath:      string;
	readonly expectedHeadHash?: string | undefined;
	readonly reason?:           string | undefined;
	readonly repo?:             string | undefined;
}

/** insrc_workflow_ack_drift (Story e1bfe4a4e63b6e95/s3): clear one record's drift flag with a reason, bound like insrc_workflow_end. */
export async function handleInsrcWorkflowAckDrift(args: WorkflowAckDriftArgs, deps: WorkflowEndDeps = {}): Promise<ToolEnvelope> {
	const err = (msg: string): ToolEnvelope => ({ content: [{ type: 'text', text: `insrc_workflow_ack_drift: ${msg}` }], isError: true });
	if (typeof args.reason !== 'string' || args.reason.trim().length === 0) return err('`reason` is required: why the drift is accepted (recorded on the acknowledgement).');
	if (typeof args.expectedHeadHash !== 'string' || args.expectedHeadHash.length === 0) {
		return err('`expectedHeadHash` is required -- call insrc_present first and pass its headDigests, revisionDigests or driftDigests entry for this record.');
	}
	const target = await endTarget('insrc_workflow_ack_drift', args, deps);
	if ('content' in target) return target;
	try {
		return relay(await ackDriftWorkflow({ ...target, reason: args.reason }, deps));
	} catch (e) {
		return err(e instanceof Error ? e.message : String(e));
	}
}

export interface DefinitionNoteArgs {
	readonly epicHash?:       string | undefined;
	readonly target?:         Record<string, unknown> | undefined;
	readonly effect?:         Record<string, unknown> | undefined;
	readonly reason?:         string | undefined;
	readonly decidingRecord?: string | undefined;
	readonly repo?:           string | undefined;
}

/** insrc_definition_note (Story e1bfe4a4e63b6e95/s6): propose one definition note as a pending AMD. Never approves. */
export async function handleInsrcDefinitionNote(args: DefinitionNoteArgs, deps: WorkflowEndDeps = {}): Promise<ToolEnvelope> {
	const err = (msg: string): ToolEnvelope => ({ content: [{ type: 'text', text: `insrc_definition_note: ${msg}` }], isError: true });
	if (typeof args.epicHash !== 'string' || args.epicHash.trim().length === 0) return err('`epicHash` is required.');
	if (ArtifactIds.parse(`DEF-${args.epicHash}`) === undefined) return err(`\`epicHash\` '${args.epicHash}' is not an Epic hash.`);
	const t = args.target;
	if (typeof t !== 'object' || t === null) return err('`target` is required: {kind:\'constraint\', constraintId, storyId?} or {kind:\'criterion\', storyId, criterionId}.');
	if (t['kind'] === 'constraint') {
		if (typeof t['constraintId'] !== 'string' || t['constraintId'].trim() === '') return err('a constraint target needs `constraintId`.');
		if (t['storyId'] !== undefined && (typeof t['storyId'] !== 'string' || t['storyId'].trim() === '')) return err('a Story-local constraint target needs a non-blank `storyId` (omit it for a global constraint).');
	} else if (t['kind'] === 'criterion') {
		if (typeof t['storyId'] !== 'string' || t['storyId'].trim() === '' || typeof t['criterionId'] !== 'string' || t['criterionId'].trim() === '') {
			return err('a criterion target needs `storyId` and `criterionId`.');
		}
	} else return err('`target.kind` must be \'constraint\' or \'criterion\'.');
	const e = args.effect;
	if (typeof e !== 'object' || e === null || (e['kind'] !== 'replaced' && e['kind'] !== 'retired')) return err('`effect` is required: {kind:\'replaced\', text} or {kind:\'retired\'}.');
	if (e['kind'] === 'replaced' && (typeof e['text'] !== 'string' || e['text'].trim() === '')) return err('a replaced effect needs non-blank `text`.');
	if (typeof args.reason !== 'string' || args.reason.trim().length === 0) return err('`reason` is required: why the item is reworded or retired.');
	if (args.decidingRecord !== undefined && (typeof args.decidingRecord !== 'string' || ArtifactIds.parse(args.decidingRecord) === undefined)) {
		return err(`\`decidingRecord\` must be an artifact id (for example DEF-<hash> or ISSUE-<hash>).`);
	}
	// an explicit repo is used as given: only an omitted one falls back to the session workspace
	if (args.repo !== undefined && (typeof args.repo !== 'string' || !isAbsolute(args.repo))) {
		return err('`repo`, when given, must be the absolute path of a registered repository; omit it to use the session workspace.');
	}
	const repo = await (deps.resolveRepo ?? resolveRepoPath)(args.repo);
	if (repo === undefined || !isAbsolute(repo)) {
		return err('no absolute repo (pass `repo` as an absolute path of a registered repository, or run in a registered repo).');
	}
	const refusal = repoSchemaRefusal(repo);
	if (refusal !== undefined) return err(refusal);
	try {
		return relay(await proposeDefinitionNoteWorkflow({
			repo, epicHash: args.epicHash, target: t, effect: e, reason: args.reason,
			...(typeof args.decidingRecord === 'string' ? { decidingRecord: args.decidingRecord } : {}),
		}, deps));
	} catch (ex) {
		return err(ex instanceof Error ? ex.message : String(ex));
	}
}

export async function handleInsrcWorkflowResume(args: WorkflowResumeArgs, deps: WorkflowEndDeps = {}): Promise<ToolEnvelope> {
	const target = await endTarget('insrc_workflow_resume', args, deps);
	if ('content' in target) return target;
	try {
		return relay(await resumeDeferredWorkflow(target, deps));
	} catch (e) {
		return { content: [{ type: 'text', text: `insrc_workflow_resume: ${e instanceof Error ? e.message : String(e)}` }], isError: true };
	}
}

// ---------------------------------------------------------------------------
// insrc_present dispatch — the controller declares the documents a turn shows.
// ---------------------------------------------------------------------------

/** The most documents one insrc_present call may name. */
export const PRESENT_MAX_DOCUMENTS = 20;

export interface InsrcPresentArgs {
	readonly documents: readonly string[];
	/** Who is presenting: the IDE review pane, or the named CLI host. Optional —
	 *  omitted by IDE-pane turns and legacy callers, whose answer keeps today's
	 *  exact shape (no documents[]). Declarative identity from the calling agent:
	 *  it selects the presentation hint and is NEVER used for authorization. */
	readonly invoker?:  PresentInvoker | undefined;
	/** The presenting environment: a desktop with a GUI browser, or an interactive
	 *  terminal without one (e.g. SSH). Optional; pairs with invoker to pick the hint. */
	readonly mode?:     PresentMode | undefined;
	readonly repo?:     string | undefined;
}

/** Who may declare a presentation (make-insrc-present-host-independent-cli):
 *  the two IDE review panes and the three CLI hosts. */
export const PRESENT_INVOKERS = ['vscode', 'jetbrains', 'cli-claude', 'cli-codex', 'cli-vibe'] as const;
export type PresentInvoker = typeof PRESENT_INVOKERS[number];

/** The presenting environments a CLI host may declare. */
export const PRESENT_MODES = ['desktop', 'remote'] as const;
export type PresentMode = typeof PRESENT_MODES[number];

/** One declared name's resolution outcome, in the additive `documents[]`. */
export type PresentStatus =
	| 'resolved'        // matched exactly one pending document; the descriptor is complete
	| 'ambiguous'       // matched more than one pending document; never guessed
	| 'unknown'         // not a recognized artifact id or document path
	| 'not-pending'     // a well-formed name that is not on the pending-approval list
	| 'missing-file'    // the pending record's document path does not exist on disk
	| 'unreadable'      // the document file exists but cannot be read
	| 'daemon-error'    // the pending-list read failed; the reason says why
	| 'no-handler';     // no CLI host can view this document: the entry is the path, nothing more

/** The per-name record of the additive `documents[]` answer (present only when
 *  the caller declared an invoker). A `no-handler` entry carries exactly the
 *  absolute path; failure statuses carry a one-line reason. */
export interface InsrcPresentDocument {
	readonly requestedName: string;
	readonly status: PresentStatus;
	readonly reason?: string;
	readonly artifactId?: string;
	readonly title?: string;
	readonly kind?: string;
	readonly repoRelativePath?: string;
	readonly absolutePath?: string;
	readonly reviewState?: string;
	/** Hash of the document file the pending scan read. Ordinary entries only. */
	readonly documentHash?: string;
	/** Hash of the record itself, set only for a correction entry: what insrc_workflow_correct binds to. */
	readonly headHash?: string;
	readonly presentationHint?: 'browser' | 'conversation' | 'path-only';
}

/** Test seams: the pending-list call and the repo resolver. */
export interface InsrcPresentDeps extends UnaryRpcDeps {
	readonly resolveRepo?: ((explicit: string | undefined) => Promise<string | undefined>) | undefined;
}

/** True when the pending record names the document: the artifact id (compared
 *  without regard to case, since older records carry an uppercase story and
 *  newer ones a lowercase one) or the document's repo-relative or absolute path.
 *  The chat plugin applies the same rule in `namesDocument`
 *  (vscode-plugin/src/chat/review-presenter.ts): keep the two in step, which the
 *  shared vectors in present-dispatch.test.ts and review-presenter.test.ts check. */
function namesPending(name: string, doc: { artifactId: string; mdPath: string }): boolean {
	if (doc.artifactId.toLowerCase() === name.toLowerCase()) return true;
	return doc.mdPath === name || doc.mdPath.endsWith(`/${name}`);
}

/** Answer which declared names are pending and openable. Reads the pending list
 *  through the daemon; changes nothing. */
export async function handleInsrcPresent(
	args: InsrcPresentArgs,
	deps: InsrcPresentDeps = {},
): Promise<{ content: { type: 'text'; text: string }[]; isError?: boolean }> {
	const err = errorResult;

	const docs: unknown = args.documents;
	if (!Array.isArray(docs) || docs.length === 0 || docs.length > PRESENT_MAX_DOCUMENTS
		|| docs.some((d) => typeof d !== 'string' || d.length === 0)) {
		return err('insrc_present: `documents` must be one to ' + PRESENT_MAX_DOCUMENTS + ' non-empty strings (artifact ids or repo-relative paths).');
	}
	const names = [...new Set(docs as string[])];

	// invoker/mode are optional, but a present-but-unlisted value is refused — never
	// defaulted or guessed (a typo must never silently pick a presentation path).
	const invoker = args.invoker;
	if (invoker !== undefined && !(PRESENT_INVOKERS as readonly string[]).includes(invoker)) {
		return err('insrc_present: `invoker` must be one of ' + PRESENT_INVOKERS.join(' | ') + ' (or omitted).');
	}
	const mode = args.mode;
	if (mode !== undefined && !(PRESENT_MODES as readonly string[]).includes(mode)) {
		return err("insrc_present: `mode` must be 'desktop' | 'remote' (or omitted).");
	}

	const repo = await (deps.resolveRepo ?? resolveRepoPath)(args.repo);
	if (repo === undefined || repo.length === 0) {
		return err('insrc_present: no repo (pass `repo`, or run in a registered repo) — the pending list cannot be read.');
	}
	const refusal = repoSchemaRefusal(repo);
	if (refusal !== undefined) return err(`insrc_present: ${refusal}`);
	try {
		// A thrown read (e.g. an unreachable daemon) reaches the SAME answer shape as a
		// structured { error }: today's text for a no-invoker caller, per-name
		// daemon-error records for a declaring one — never a bare catch-all text.
		const pending = await pendingWorkflow({ repo }, deps)
			.catch((e: unknown): WorkflowPendingResult | WorkflowPendingError => ({ error: e instanceof Error ? e.message : String(e) }));
		if ('error' in pending) {
			// The legacy isError text answer is kept for a caller that declared no invoker; a
			// declaring caller additionally receives the per-name daemon-error records (CR2).
			if (invoker === undefined) return err(`insrc_present: ${pending.error}`);
			return {
				content: [{
					type: 'text',
					text: JSON.stringify({
						presented: [], notPending: names,
						documents: names.map((n): InsrcPresentDocument => ({ requestedName: n, status: 'daemon-error', reason: pending.error })),
					}),
				}],
				isError: true,
			};
		}
		// Every pending record is presentable: document-backed ones (a non-empty mdPath) by
		// path, and document-less ones (an empty mdPath, e.g. an AMD amendment) by artifact
		// id — the review pane opens those through the daemon's evidence read
		// (ISSUE-6dbf14435972af7a).
		const openable = pending.artifacts;
		// Code review round 5 finding 3: correction eligibility is checked for EVERY declared name FIRST,
		// not only ones the primary pending list leaves unresolved -- the SAME reordering already applied
		// to the VS Code review presenter (round 4 finding 2). Without this, a name both on the ordinary
		// pending list AND genuinely hash-mismatched was answered `presented` via the primary match alone,
		// with no correctionDigests entry, even though the presenter opens that SAME name as a correction
		// target -- leaving insrc_workflow_correct's own caller with no digest to bind to what was actually
		// shown. Tolerant of an older daemon that does not yet know this method, or any other
		// malformed/error reply: every name simply falls through to the ordinary match in that case.
		// name -> the headHash the correction check read, so insrc_workflow_correct's own caller can bind
		// its eventual call back to this exact preview (code review round 4 finding 3). Additive: absent
		// entirely when nothing used the fallback, so an existing caller reading only presented/notPending
		// sees no shape change.
		const correctionDigests: Record<string, string> = {};
		// Code review round 7 finding 1: the VS Code pane and this tool's own caller each read the
		// artifact independently (a separate `workflow.correctionPresentable` call apiece), so a body
		// change between the two reads could leave the pane showing one snapshot while the caller's
		// digest authorizes another -- a gap no caller-side check alone can close, since the caller never
		// had the content to compare against. Closed at the actual governed approval boundary (the
		// in-chat yes this tool's own description requires before insrc_workflow_correct, never the pane)
		// by answering the SAME description/body/citations this digest covers, read in the ONE call
		// below, so the summary the controller presents for approval is bound to the exact content the
		// eventual correction call will certify -- not a separate, differently-timed read of its own.
		const correctionContent: Record<string, { description: string; body: Readonly<Record<string, unknown>>; citations: readonly unknown[] }> = {};
		let mismatched: { presentable: readonly { requestedName: string; artifactId: string; mdPath: string; headHash: string; description: string; body: Readonly<Record<string, unknown>>; citations: readonly unknown[]; drift?: Readonly<Record<string, unknown>> | undefined }[] } | { error: string };
		try { mismatched = await correctionPresentableWorkflow({ repo, names }, deps); }
		catch { mismatched = { error: 'unreachable' }; }
		const corrected = !('error' in mismatched) && Array.isArray(mismatched.presentable) ? mismatched.presentable : [];
		for (const p of corrected) {
			correctionDigests[p.requestedName] = p.headHash;
			correctionContent[p.requestedName] = { description: p.description, body: p.body, citations: p.citations };
		}
		const correctedNames = new Set(corrected.map((p) => p.requestedName));
		const correctionDrift = new Map(corrected.filter((p) => p.drift !== undefined).map((p) => [p.requestedName, p.drift!] as const));
		// A name that matches more than one document (a bare `PLAN.md` among several Stories') is
		// ambiguous: it is reported as not presented rather than guessed at. A name the correction check
		// already resolved is presented through THAT answer and never re-matched against the primary list.
		const presented = names.filter((n) => correctedNames.has(n) || openable.filter((a) => namesPending(n, a)).length === 1);
		// Story e1bfe4a4 s2: a name still unresolved may be an APPROVED record insrc_workflow_revise accepts. It is
		// reported apart, as `revisable`, with the digest and the content that digest covers -- never as
		// `presented`, so nothing reads it as up for approval. Tolerant of an older daemon or an error reply.
		const leftover = names.filter((n) => !presented.includes(n));
		const revisionDigests: Record<string, string> = Object.create(null) as Record<string, string>;
		const revisionContent = Object.create(null) as Record<string, { artifactId: string; status: string; description: string; body: Readonly<Record<string, unknown>>; citations: readonly unknown[] }>;
		// Story e1bfe4a4 s3: name -> the record's drift flag, for every presented or revisable (or acknowledge-only) name
		// that carries one; and name -> digest for a flagged COMPLETED record, which insrc_workflow_ack_drift binds to.
		const drift = Object.create(null) as Record<string, Readonly<Record<string, unknown>>>;
		const driftDigests: Record<string, string> = Object.create(null) as Record<string, string>;
		// ISSUE-e6fe1bd40fa2d434: an open Epic or Story unit record named explicitly -- no document, never approvable --
		// is listed as `endable` with the digest insrc_workflow_end binds to; never as presented, revisable or approvable.
		const endableDigests: Record<string, string> = Object.create(null) as Record<string, string>;
		const endableContent = Object.create(null) as Record<string, { artifactId: string; status: string; description: string }>;
		if (leftover.length > 0) {
			let revisions: Awaited<ReturnType<typeof revisionPresentableWorkflow>>;
			try { revisions = await revisionPresentableWorkflow({ repo, names: leftover }, deps); }
			catch { revisions = { error: 'unreachable' }; }
			const found = !('error' in revisions) && Array.isArray(revisions.presentable) ? revisions.presentable : [];
			for (const r of found) {
				if (!leftover.includes(r.requestedName)) continue;
				if (r.endOnly === true) {
					endableDigests[r.requestedName] = r.headHash;
					endableContent[r.requestedName] = { artifactId: r.artifactId, status: r.status, description: r.description };
					continue;
				}
				if (r.drift !== undefined) drift[r.requestedName] = r.drift;
				if (r.revisable === false) {
					// a flagged completed record: its digest binds an acknowledgement only, never a revision
					if (r.drift !== undefined) driftDigests[r.requestedName] = r.headHash;
					continue;
				}
				revisionDigests[r.requestedName] = r.headHash;
				revisionContent[r.requestedName] = { artifactId: r.artifactId, status: r.status, description: r.description, body: r.body, citations: r.citations };
			}
		}
		// Own keys only: a declared name such as `constructor` must not match an inherited Object.prototype member.
		const revisable = leftover.filter((n) => Object.hasOwn(revisionDigests, n));
		const acknowledgeable = leftover.filter((n) => Object.hasOwn(driftDigests, n));
		const endable = leftover.filter((n) => Object.hasOwn(endableDigests, n));
		const notPending = leftover.filter((n) => !Object.hasOwn(revisionDigests, n) && !Object.hasOwn(driftDigests, n) && !Object.hasOwn(endableDigests, n));
		// name -> the headHash the daemon read for a name presented through the pending list (a pending
		// record or a deferred ISSUE): what insrc_workflow_end / insrc_workflow_resume bind to. Additive and
		// absent when no such entry carries a digest (an older daemon sends none).
		const headDigests: Record<string, string> = {};
		for (const n of presented) {
			if (correctedNames.has(n)) {
				// a correction-presented record keeps its drift flag (the correction answer carries it)
				const flag = correctionDrift.get(n);
				if (flag !== undefined) drift[n] = flag;
				continue;
			}
			const entry = openable.find((a) => namesPending(n, a));
			const hash = entry?.headHash;
			if (typeof hash === 'string' && hash.length > 0) headDigests[n] = hash;
			const flag = (entry as { drift?: Readonly<Record<string, unknown>> } | undefined)?.drift;
			if (flag !== undefined) drift[n] = flag;
		}
		// The additive per-name records: only a caller that declared an invoker receives
		// them, so an IDE-pane turn or legacy caller keeps the answer without them (CR10).
		// A name answered by the revisable / acknowledgeable / endable maps is not up for
		// approval, but it is not misspelt either, so its record says where to look.
		const elsewhere = new Set([...revisable, ...acknowledgeable, ...endable]);
		const documents = invoker === undefined ? undefined
			: names.map((name): InsrcPresentDocument => elsewhere.has(name)
				? { requestedName: name, status: 'not-pending', reason: 'not up for approval — see revisable, acknowledgeable or endable in this answer' }
				: presentDocumentFor(name, { repo, openable, corrected, invoker, mode }));
		return {
			content: [{
				type: 'text',
				text: JSON.stringify({
					presented, notPending,
					...(documents !== undefined ? { documents } : {}),
					...(Object.keys(headDigests).length > 0 ? { headDigests } : {}),
					...(Object.keys(correctionDigests).length > 0 ? { correctionDigests, correctionContent } : {}),
					...(revisable.length > 0 ? { revisable, revisionDigests, revisionContent } : {}),
					...(acknowledgeable.length > 0 ? { acknowledgeable, driftDigests } : {}),
					...(endable.length > 0 ? { endable, endableDigests, endableContent } : {}),
					...(Object.keys(drift).length > 0 ? { drift } : {}),
				}),
			}],
		};
	} catch (e) {
		return err(`insrc_present: ${e instanceof Error ? e.message : String(e)}`);
	}
}

/** The hint rule, applied uniformly by EVERY branch: an IDE invoker (vscode /
 *  jetbrains) never carries a hint — the review pane owns presentation; a CLI
 *  invoker gets the branch's own hint. */
function hintFor(invoker: PresentInvoker, hint: 'browser' | 'conversation' | 'path-only'): 'browser' | 'conversation' | 'path-only' | undefined {
	return invoker === 'vscode' || invoker === 'jetbrains' ? undefined : hint;
}

/** A declared name in a form the tool accepts — an artifact id (`LLD-<hash>-s5`,
 *  `AMD-<hash>-9`) or a document path. Anything else is `unknown` rather than a
 *  guessed `not-pending`: the handler never scans the artifact store (the daemon
 *  owns artifact state), so the name's own form is the only honest distinction. */
const ARTIFACT_ID_FORM = /^[A-Za-z][A-Za-z0-9]*-[0-9a-z]{3,}(-[0-9a-z]+)*$/i;
const DOCUMENT_PATH_FORM = /\.(md|html)$/i;

/** Compute one declared name's per-name record (the additive `documents[]`).
 *  Pure over the pending payload, the correction answer and a read probe of the
 *  resolved path; a multi-document match is never guessed at, and a document no
 *  CLI host can view answers exactly its absolute path. */
function presentDocumentFor(
	name: string,
	ctx: {
		repo:      string;
		openable:  readonly { artifactId: string; kind: string; title: string; mdPath: string; state?: string; documentHash?: string }[];
		corrected: readonly { requestedName: string; artifactId: string; headHash: string; description?: string; body?: Readonly<Record<string, unknown>> }[];
		invoker:   PresentInvoker;
		mode:      PresentMode | undefined;
	},
): InsrcPresentDocument {
	const correction = ctx.corrected.find((p) => p.requestedName === name);
	if (correction !== undefined) {
		// Resolved through the correction fallback: the digest's own read is the version the
		// caller presents; its rendered document is deliberately never opened (mdPath ''), so
		// the entry answers the lifecycle record's path. Kind comes from the canonical id's
		// own prefix and the title from the correction content — the payload carries both.
		const bodyTitle = correction.body?.['title'];
		const correctionHint = hintFor(ctx.invoker, 'path-only');
		return {
			requestedName: name,
			status: 'resolved',
			artifactId: correction.artifactId,
			kind: correction.artifactId.slice(0, correction.artifactId.indexOf('-')),
			title: typeof bodyTitle === 'string' && bodyTitle.length > 0 ? bodyTitle : correction.description ?? '',
			reviewState: 'pending',
			headHash: correction.headHash,
			absolutePath: join(ctx.repo, ARTIFACTS_DIR, `${correction.artifactId}.json`),
			...(correctionHint !== undefined ? { presentationHint: correctionHint } : {}),
			reason: 'resolved through the correction fallback: the rendered document is stale relative to the canonical head',
		};
	}

	const matches = ctx.openable.filter((a) => namesPending(name, a));
	if (matches.length > 1) {
		return { requestedName: name, status: 'ambiguous', reason: `the name matches ${matches.length} pending documents — declare a longer, unambiguous path` };
	}
	const doc = matches[0];
	if (doc === undefined) {
		return ARTIFACT_ID_FORM.test(name) || DOCUMENT_PATH_FORM.test(name)
			? { requestedName: name, status: 'not-pending', reason: 'not on the pending-approval list — misspelt or already decided' }
			: { requestedName: name, status: 'unknown', reason: 'not a recognized artifact id or document path' };
	}

	const base = {
		requestedName: name,
		artifactId: doc.artifactId,
		title: doc.title,
		kind: doc.kind,
		reviewState: doc.state ?? 'pending',
		// The payload's documentHash is carried even when '' (a document-less record): it is
		// the t1-scan's own value and the version binding's honest state. Only an older
		// daemon that omits the field entirely leaves it out.
		...(typeof doc.documentHash === 'string' ? { documentHash: doc.documentHash } : {}),
	};

	if (doc.mdPath === '') {
		// A document-less record (e.g. an AMD amendment): the review pane opens it through
		// the evidence read; a CLI host gets the lifecycle record's path (ISSUE-6dbf14435972af7a).
		const amdHint = hintFor(ctx.invoker, 'path-only');
		return { ...base, status: 'resolved', absolutePath: join(ctx.repo, ARTIFACTS_DIR, `${doc.artifactId}.json`), ...(amdHint !== undefined ? { presentationHint: amdHint } : {}) };
	}

	const absolutePath = isAbsolute(doc.mdPath) ? doc.mdPath : join(ctx.repo, doc.mdPath);
	const repoRelativePath = relative(ctx.repo, absolutePath);
	try {
		// A read probe distinguishes missing from unreadable without loading the document.
		const fd = openSync(absolutePath, 'r');
		closeSync(fd);
	} catch (e) {
		const code = (e as NodeJS.ErrnoException).code;
		return {
			...base,
			status: code === 'ENOENT' ? 'missing-file' : 'unreadable',
			reason: code === 'ENOENT'
				? "the pending record's document path does not exist on disk"
				: `the document file cannot be read (${code ?? 'unknown error'})`,
			repoRelativePath, absolutePath,
			...(hintFor(ctx.invoker, 'path-only') !== undefined ? { presentationHint: hintFor(ctx.invoker, 'path-only') as 'path-only' } : {}),
		};
	}

	if (!repoRelativePath.endsWith('.md')) {
		// A document no terminal presents natively (e.g. an HTML companion): a DESKTOP CLI
		// session still opens it in the default browser (the browser is the handler), an IDE
		// pane opens it as it does today; every other caller answers exactly the path.
		if (ctx.mode === 'desktop') {
			const browserHint = hintFor(ctx.invoker, 'browser');
			return { ...base, status: 'resolved', repoRelativePath, absolutePath, ...(browserHint !== undefined ? { presentationHint: browserHint } : {}) };
		}
		const noHandlerHint = hintFor(ctx.invoker, 'path-only');
		return { requestedName: name, status: 'no-handler', absolutePath, ...(noHandlerHint !== undefined ? { presentationHint: noHandlerHint } : {}) };
	}

	const presentationHint = hintFor(ctx.invoker, ctx.mode === 'desktop' ? 'browser' : 'conversation');   // remote, or a CLI invoker without a mode: the conservative default
	return { ...base, status: 'resolved', repoRelativePath, absolutePath, ...(presentationHint !== undefined ? { presentationHint } : {}) };
}

// ---------------------------------------------------------------------------
// insrc_workflow_run dispatch — async start / poll / abort.
// ---------------------------------------------------------------------------

/** Parsed args of `insrc_workflow_run`; every field optional (the phase is
 *  inferred from which are set: abort > poll > start). */
export interface WorkflowRunArgs {
	readonly workflow?: string | undefined;
	readonly focus?:    string | undefined;
	readonly params?:   Record<string, unknown> | undefined;
	readonly repo?:     string | undefined;
	readonly poll?:     string | undefined;
	readonly cursor?:   number | undefined;
	readonly abort?:    string | undefined;
}

/** MCP tool result envelope (text carrying the JSON dispatch result). */
interface WorkflowRunEnvelope {
	readonly content:  { readonly type: 'text'; readonly text: string }[];
	readonly isError?: boolean;
	readonly [key: string]: unknown;
}

const POLL_GUIDANCE =
	'Call insrc_workflow_run with { poll: <runId>, cursor: 0 } repeatedly to stream ' +
	'progress; relay each batch to the user until status is done/error. ' +
	'Abort with { abort: <runId> }.';

/** Render one progress frame as a short human line for the poll `progress[]`. */
function renderFrame(f: WorkflowProgress): string {
	const detail = [
		f.stepId,
		f.runner,
		f.attempt !== undefined ? `attempt ${f.attempt}` : undefined,
		f.detail,
	].filter((s): s is string => typeof s === 'string' && s.length > 0).join(' · ');
	return detail.length > 0 ? `▸ ${f.phase} — ${detail}` : `▸ ${f.phase}`;
}

/** Async dispatch: abort > poll > start. Returns a plain object serialized into
 *  the tool's text content. `deps` is a test seam for the unary socket calls. */
export async function handleWorkflowRun(
	args:   WorkflowRunArgs,
	deps:   UnaryRpcDeps = {},
	client?: StepClient | undefined,
): Promise<WorkflowRunEnvelope> {
	try {
		const result = await dispatchWorkflowRun(args, deps, client);
		const isError = 'error' in result && result['error'] !== undefined && result['status'] !== 'running';
		return {
			content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
			...(isError ? { isError: true } : {}),
		};
	} catch (err) {
		const msg = err instanceof Error ? err.message : String(err);
		log.warn({ err: msg }, 'insrc_workflow_run failed');
		return { content: [{ type: 'text', text: JSON.stringify({ error: `workflow.run failed: ${msg}` }, null, 2) }], isError: true };
	}
}

async function dispatchWorkflowRun(
	args:   WorkflowRunArgs,
	deps:   UnaryRpcDeps,
	client?: StepClient | undefined,
): Promise<Record<string, unknown>> {
	// ABORT — highest precedence.
	if (typeof args.abort === 'string' && args.abort.length > 0) {
		const { ok } = await abortRun(args.abort, deps);
		return { aborted: ok, runId: args.abort };
	}
	// POLL.
	if (typeof args.poll === 'string' && args.poll.length > 0) {
		const cursor = typeof args.cursor === 'number' && args.cursor >= 0 ? args.cursor : 0;
		const res    = await pollRun(args.poll, cursor, deps);
		const progress = res.frames.map(renderFrame);
		const done = res.status === 'done' && res.result !== undefined;
		return {
			status:   res.status,
			progress,
			cursor:   res.cursor,
			...(done
				? {
					artifact: res.result!.path,
					runId:    res.result!.runId,
					...(res.model !== undefined ? { model: res.model } : {}),
					...(res.result!.review !== undefined
						? { review: { verdict: res.result!.review.verdict, counts: res.result!.review.counts } }
						: {}),
				}
				: {}),
			...(res.status === 'error' || res.status === 'unknown'
				? { error: res.error ?? 'workflow.run: error' }
				: {}),
		};
	}
	// START.
	if (typeof args.workflow === 'string' && args.workflow.length > 0 && typeof args.focus === 'string' && args.focus.length > 0) {
		// the run writes artifacts into a repository: the daemon is told an absolute one, never left to pick its own
		const repo = await resolveRepoPath(args.repo);
		if (repo === undefined || !isAbsolute(repo)) {
			return { error: 'insrc_workflow_run: no absolute repo (pass `repo` as an absolute path of a registered repository, or run in a registered repo).' };
		}
		const { runId } = await startRun({
			workflow: args.workflow,
			focus:    args.focus,
			repo,
			...(args.params !== undefined ? { params: args.params } : {}),
			...(client      !== undefined ? { client }              : {}),
		}, deps);
		return { runId, next: 'poll', guidance: POLL_GUIDANCE };
	}
	return {
		error: 'insrc_workflow_run: provide { workflow, focus } to START, ' +
			'{ poll: <runId>, cursor } to POLL, or { abort: <runId> } to ABORT.',
	};
}

/**
 * Wire the built server to stdio + block until the transport
 * closes. Used by `bin/insrc-mcp`.
 */
export async function runInsrcMcpStdio(): Promise<void> {
	// The step tools run in the daemon (Story s11): this process registers no
	// builtin tools, data drivers or workflow runners, and opens no store.
	const server = buildInsrcMcpServer();
	const transport = new StdioServerTransport();
	await server.connect(transport);
	log.info({}, 'insrc-mcp: stdio server connected');
	// The transport will keep the process alive until stdin closes.
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** A progress frame's data as a progress event: a ProgressEvent is passed as it
 *  is, anything else becomes a stage event labelled with its text. */
function progressEventOf(data: unknown): ProgressEvent {
	const d = data as Partial<ProgressEvent> | null | undefined;
	if (d !== null && typeof d === 'object' && (d.kind === 'stage' || d.kind === 'token')) return d as ProgressEvent;
	const label = typeof data === 'string' ? data : JSON.stringify(data);
	return { kind: 'stage', operation: 'workflow.run', stageId: 'step', stageLabel: label, index: 0, total: null };
}

/** The calling client's identity from its MCP initialize `clientInfo.name`:
 *  Claude Code → 'claude', Codex → 'codex'; undefined for any other client.
 *  Only the identity is forwarded; the daemon maps it to a model family. */
function detectClient(name: string | undefined): StepClient | undefined {
	if (name === undefined) return undefined;
	const n = name.toLowerCase();
	if (n.includes('codex'))  return 'codex';
	if (n.includes('claude')) return 'claude';
	if (n.includes('vibe'))   return 'vibe';
	return undefined;
}

function errorResult(message: string): {
	content: { type: 'text'; text: string }[];
	isError: true;
} {
	return {
		content: [{ type: 'text', text: message }],
		isError: true,
	};
}

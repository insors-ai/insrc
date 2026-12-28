/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Workflow orchestration hooks: per-workflow decomposer + synthesizer
 * plumbing. The MCP tool + CLI both go through this module — it's
 * the seam that maps a WorkflowIntent to (a) a decomposer prompt
 * for the outer LLM, and (b) a synthesizer prompt + artifact
 * validator for the wrap-up turn.
 *
 * Phase A only implements the `stub` workflow. Later phases plug
 * in `define`, `design.epic`, `design.story`, and the tracker
 * workflows via the same seam.
 */

import { getLogger } from '../shared/logger.js';
import type { ArtifactModelAttribution, Citation, WorkflowIntent, WorkflowName, WorkflowPlan } from './types.js';
import { singleModelAttribution } from './attribution.js';
import type { Party } from './review-history/review/party.js';
import type { BoundaryFinding, ValidationResult } from './synthesizer.js';
import type { Alternative } from './artifacts/hld.js';
import { checkNonPathCitationRefs, renderCitationBlock, validateBodyAndCitations } from './synthesizer.js';
import {
	isCitationArray,
	isStubArtifact,
	renderStubMarkdown,
	STUB_ARTIFACT_JSON_SCHEMA,
	STUB_SCHEMA_VERSION,
	type StubArtifact,
} from './artifacts/stub.js';
import {
	checkConstraintCoverage,
	checkStoryDependencyGraph,
	DEFINE_SCHEMA_VERSION,
	isCitationArray as isDefineCitationArray,
	isDefineBody,
	renderDefineMarkdown,
	type DefineArtifact,
	type DefineBody,
	type DefineStory,
} from './artifacts/define.js';
import {
	EXTEND_SCHEMA_VERSION,
	renderExtendMarkdown,
	type ExtendArtifact,
	type ExtendEvidence,
	type ExtendScope,
} from './artifacts/extend.js';
import {
	isCitationArray as isSpecCitationArray,
	isSpecBody,
	renderSpecMarkdown,
	SPEC_SCHEMA_VERSION,
	type SpecArtifact,
} from './artifacts/spec.js';
import {
	isCitationArray as isIssueCitationArray,
	isIssueBody, isDesignImpact,
	ISSUE_SCHEMA_VERSION,
	renderIssueMarkdown,
	type IssueArtifact,
} from './artifacts/issue.js';
import {
	checkContractDependencyGraph,
	checkInterfaceSketchTypeLevel,
	checkOwnershipConsistency,
	checkRolloutCoverage,
	checkStoryCoverage,
	HLD_SCHEMA_VERSION,
	isCitationArray as isHldCitationArray,
	isAlternative,
	isHldBody,
	reconcileDependsFromConsumers,
	renderHldMarkdown,
	type HldArtifact,
} from './artifacts/hld.js';
import {
	checkAcceptanceMapping,
	checkApiSignaturesTypeLevel,
	checkImplementOwnership,
	checkSharedContractRefs,
	computeHldEffectiveHash,
	extractHldContextSlice,
	findAdjacentScopeViolations,
	isCitationArray as isLldCitationArray,
	isLldBody,
	LLD_SCHEMA_VERSION,
	renderLldMarkdown,
	type LldArtifact,
	type LldBody,
} from './artifacts/lld.js';
import {
	checkPlanTaskGraph,
	checkTestStrategyCoverage,
	isCitationArray as isPlanCitationArray,
	isPlanBody,
	PLAN_SCHEMA_VERSION,
	renderPlanMarkdown,
	type PlanArtifact,
	type PlanBody,
} from './artifacts/plan.js';
import { assertMayReviseDraft } from './team/author-gate.js';
import { TeamGateRefusedError } from './team/gate.js';
import { isToolDenied } from './tracker/tool-denied.js';
import { appendStoryToDefine, definitionHeadJsonPath, nextStoryId, readBaseHld, readDefinitionHead, readDefineArtifact, requireApprovedEpic, requireApprovedHld, requireApprovedLld, requireApprovedPlan } from './gates.js';
import { approvalStateOf } from './artifact-core/approval-view.js';
import { renderIssueEpicBody } from './tracker/conventions.js';
import { readTrackerMeta } from './tracker/refs.js';
import { acquireClaimMutex, pendingCreatePath, readClaim, withOwnedFence } from './tracker/pending-create-claim.js';
import {
	isTrackerChecklistResult,
	isTrackerPostRefs,
	isTrackerPushRefs,
	isTrackerSyncRefs,
	renderTrackerMarkdown,
	TRACKER_SCHEMA_VERSION,
	type TrackerArtifact,
	type TrackerChecklistResult,
	type TrackerPostRefs,
	type TrackerPushRefs,
	type TrackerSyncRefs,
} from './artifacts/tracker.js';
import { MissingAnchorError } from './artifact-ids.js';
import { artifactJsonPath, defineArtifactId, defineArtifactPaths, hldArtifactId, hldArtifactPaths, IMPLIED_ISSUE_STORY_ID, inheritedEpicSlug, inheritedStandalone, issueArtifactId, lldArtifactId, lldArtifactPaths, planArtifactId, planArtifactPaths, requireEpicAnchor, resolveEpicAnchor, scopeAnalyzeCachePath, stampRootAnchor, workItemAnchorCreatedAt, workItemKindOf, writeArtifact, writeAtomic } from './storage.js';
import { basename, dirname, join as joinPath } from 'node:path';
import { validateErDefinition, type ErDefinition } from './artifacts/companion/er.js';
import { validateUxDefinition, type UxDefinition } from './artifacts/companion/ux.js';
import { validateSequenceDefinition, type SequenceDefinition } from './artifacts/companion/sequence.js';
import { validateComponentDependencyDefinition, type ComponentDependencyDefinition } from './artifacts/companion/component.js';
import { renderErCompanion, renderUxCompanion, renderSequenceCompanion, renderComponentCompanion, DiagramGenerationError } from './artifacts/companion/render.js';
import type { CompanionArtifactRef, CompanionHeader } from './artifacts/companion/types.js';
import { resolveCompanionHeader, type CompanionHeaderDeps, type CompanionHeaderSource } from './artifacts/companion/header.js';
import { ER_DEFINITION_PROPERTY_SCHEMA, COMPANIONS_PROPERTY_SCHEMA, ER_CONTENT_GATE_RULE } from './artifacts/companion/er-schema.js';
import { UX_DEFINITION_PROPERTY_SCHEMA, UX_CONTENT_GATE_RULE } from './artifacts/companion/ux-schema.js';
import { SEQUENCE_DEFINITION_PROPERTY_SCHEMA, SEQUENCE_CONTENT_GATE_RULE } from './artifacts/companion/sequence-schema.js';
import { COMPONENT_DEFINITION_PROPERTY_SCHEMA, COMPONENT_CONTENT_GATE_RULE } from './artifacts/companion/component-schema.js';
import { ADHERENCE_PROPERTY_SCHEMA } from './artifacts/companion/adherence.js';
import { linkDocsToIssues } from './tracker/link.js';
import { bindArtifact } from './tracker/binding.js';
import { unitIssueOf } from './tracker/unit-head.js';
import { taskHeadIdOf } from './tasks/lookup.js';
import { readFileSync, unlinkSync } from 'node:fs';
import {
	AmendmentApplyError,
	applyAmendments,
	getEffectiveHash,
	listApprovedAmendments,
	nextAmendmentId,
	proposeAmendment,
	type Amendment,
	type AmendmentRecord,
} from './amendments/index.js';
import { isAmendment } from './amendments/types.js';
import { RequirementIds } from './artifact-ids.js';
import {
	validateFunctionalDefinition,
	type FunctionalDefinition,
	type FunctionalRequirement,
} from './artifacts/functional-definition.js';
import { assertEpicHash, computeEpicHash } from './hash.js';
import { SIZE_CLASSES, isIssueKind, type SizeClass } from './triage/types.js';
import { isStandaloneParams, standaloneStoryContext } from './runners/design-story/standalone.js';
import { resolveEpicImpact } from './epic-impact-gate.js';
import { epicImpactSchema } from './runners/epic-impact-schema.js';
import { deriveSlug } from './slug.js';
import { PATH_FORM_RULE } from './runners/scope-prompts.js';

const log = getLogger('workflow:orchestrator');

// ---------------------------------------------------------------------------
// Decomposer
// ---------------------------------------------------------------------------

export interface DecomposerPrompt {
	readonly systemPrompt: string;
	readonly userTurn:     string;
	readonly schema:       Record<string, unknown>;
}

/** Build the decomposer prompt for a given intent. The outer LLM
 *  emits a WorkflowPlan matching `schema`, then the framework
 *  hands it to `executor.startRun`. */
export function prepareDecompose(intent: WorkflowIntent): DecomposerPrompt {
	switch (intent.workflow) {
		case 'stub':         return stubDecomposer(intent);
		case 'brainstorm':   return brainstormDecomposer(intent);
		case 'issue':        return issueDecomposer(intent);
		case 'define':       return defineDecomposer(intent);
		case 'design.epic':  return designEpicDecomposer(intent);
		case 'design.story': return designStoryDecomposer(intent);
		case 'plan':         return planDecomposer(intent);
		case 'tracker.push':
		case 'tracker.sync':
		case 'tracker.post':
			return trackerDecomposer(intent);
		default:
			throw new Error(`prepareDecompose: workflow '${intent.workflow}' not yet supported`);
	}
}

function stubDecomposer(intent: WorkflowIntent): DecomposerPrompt {
	const systemPrompt = [
		'You are the workflow decomposer for the `stub` workflow.',
		'The stub workflow demonstrates the framework skeleton with three deterministic steps.',
		'',
		'Emit a plan with EXACTLY three steps, all of runner type `echo.a`, `echo.b`, `echo.c` in order.',
		'Each step has an id `s1`, `s2`, `s3`. Params are freeform objects; use `$s1.echoed` in s2 and `$s1.echoed` / `$s2.marker` in s3 to demonstrate placeholder substitution.',
		'',
		'The plan must satisfy the schema below. Do not deviate.',
	].join('\n');
	const userTurn = `Focus: ${intent.focus}\nRepo: ${intent.repoPath}\nEmit the plan JSON now.`;
	const schema = {
		type: 'object',
		required: ['workflow', 'steps'],
		properties: {
			workflow: { const: 'stub' },
			rationale: { type: 'string' },
			steps: {
				type:     'array',
				minItems: 3,
				maxItems: 3,
				items: {
					type: 'object',
					required: ['id', 'runner', 'params'],
					properties: {
						id:     { type: 'string', pattern: '^s[1-3]$' },
						runner: { enum: ['echo.a', 'echo.b', 'echo.c'] },
						params: { type: 'object' },
						note:   { type: 'string' },
					},
					additionalProperties: false,
				},
			},
		},
		additionalProperties: false,
	} as const;
	return { systemPrompt, userTurn, schema: schema as unknown as Record<string, unknown> };
}

/** SCAFFOLD decomposer for the `brainstorm` stage (Story S001). Emits a
 *  single-step plan (`elicit`) so the stage is invokable through the existing
 *  step loop; the real multi-turn elicitation plan is S002–S005. Keeping it a
 *  one-step plan here is deliberate — this story only proves the stage is a
 *  first-class, driveable peer. Synthesize/finalize (the persisted spec) is
 *  Story S006's SpecArtifact, so `prepareSynthesize` intentionally still
 *  reports brainstorm as not-yet-supported until then. */
function brainstormDecomposer(intent: WorkflowIntent): DecomposerPrompt {
	const systemPrompt = [
		'You are the workflow decomposer for the `brainstorm` stage (pre-workflow spec elicitation).',
		'',
		'SCAFFOLD: emit a plan with EXACTLY one step of runner `elicit` and id `s1`.',
		'The interactive questioning/convergence behaviour is added by later stories; do not add extra steps.',
		'',
		'The plan must satisfy the schema below.',
	].join('\n');
	const userTurn = `Focus (the rough idea): ${intent.focus}\nRepo: ${intent.repoPath}\nEmit the plan JSON now.`;
	const schema = {
		type: 'object',
		required: ['workflow', 'steps'],
		properties: {
			workflow:  { const: 'brainstorm' },
			rationale: { type: 'string' },
			steps: {
				type:     'array',
				minItems: 1,
				maxItems: 1,
				items: {
					type: 'object',
					required: ['id', 'runner', 'params'],
					properties: {
						id:     { type: 'string', pattern: '^s1$' },
						runner: { enum: ['elicit'] },
						params: { type: 'object' },
						note:   { type: 'string' },
					},
					additionalProperties: false,
				},
			},
		},
		additionalProperties: false,
	} as const;
	return { systemPrompt, userTurn, schema: schema as unknown as Record<string, unknown> };
}

// ---------------------------------------------------------------------------
// Synthesizer
// ---------------------------------------------------------------------------

export interface SynthesizerPrompt {
	readonly systemPrompt: string;
	readonly userTurn:     string;
	readonly schema:       Record<string, unknown>;
}

/** Build the synthesizer prompt. The outer LLM reads the executor's
 *  stepOutputs (rendered into the userTurn) and emits an artifact
 *  JSON matching `schema`. */
export function prepareSynthesize(
	intent:      WorkflowIntent,
	stepOutputs: Readonly<Record<string, unknown>>,
): SynthesizerPrompt {
	switch (intent.workflow) {
		case 'stub':         return stubSynthesizer(intent, stepOutputs);
		case 'brainstorm':   return brainstormSynthesizer(intent, stepOutputs);
		case 'issue':        return issueSynthesizer(intent, stepOutputs);
		case 'define':       return defineSynthesizer(intent, stepOutputs);
		case 'design.epic':  return designEpicSynthesizer(intent, stepOutputs);
		case 'design.story': return designStorySynthesizer(intent, stepOutputs);
		case 'plan':         return planSynthesizer(intent, stepOutputs);
		case 'tracker.push':
		case 'tracker.sync':
		case 'tracker.post':
			return trackerSynthesizer(intent, stepOutputs);
		default:
			throw new Error(`prepareSynthesize: workflow '${intent.workflow}' not yet supported`);
	}
}

function stubSynthesizer(
	intent:      WorkflowIntent,
	stepOutputs: Readonly<Record<string, unknown>>,
): SynthesizerPrompt {
	const systemPrompt = [
		'You are the synthesizer for the `stub` workflow.',
		'Emit a StubArtifact JSON matching the schema below.',
		'',
		'Every claim in `body.summary` or `body.bulletList` MUST cite at least one entry from `citations[]` using the `[[cN]]` marker.',
		'Every citation MUST reference one of the three step outputs (s1, s2, s3) — cite them as { kind: "step-output", ref: "s1" | "s2" | "s3" }.',
		PATH_FORM_RULE,
		'',
		'Do NOT include code fences, do NOT invent facts that are not in the step outputs.',
	].join('\n');
	const userTurn = [
		`Focus: ${intent.focus}`,
		'',
		'Step outputs:',
		'```json',
		JSON.stringify(stepOutputs, null, 2),
		'```',
		'',
		'Emit the artifact JSON now.',
	].join('\n');
	const schema = {
		type: 'object',
		required: ['body', 'citations'],
		properties: {
			body: {
				type: 'object',
				required: ['title', 'summary', 'bulletList'],
				properties: {
					title:      { type: 'string', minLength: 1 },
					summary:    { type: 'string', minLength: 1 },
					bulletList: { type: 'array', minItems: 1, items: { type: 'string', minLength: 1 } },
				},
				additionalProperties: false,
			},
			citations: {
				type:     'array',
				minItems: 1,
				items: {
					type: 'object',
					required: ['id', 'kind', 'ref'],
					properties: {
						id:   { type: 'string', pattern: '^c\\d+$' },
						kind: { enum: ['step-output', 'analyze-bundle', 'doc', 'code', 'stakeholder', 'convention', 'prior-artifact'] },
						ref:  { type: 'string', minLength: 1 },
						quotedText: { type: 'string' },
					},
					additionalProperties: false,
				},
			},
		},
		additionalProperties: false,
	} as const;
	return { systemPrompt, userTurn, schema: schema as unknown as Record<string, unknown> };
}

// ---------------------------------------------------------------------------
// Artifact validation + render
// ---------------------------------------------------------------------------

/** Finalize the artifact JSON emitted by the synthesizer. Fills in
 *  meta, renders markdown, runs all three validation checks, and
 *  returns the rendered strings ready for `storage.writeAtomic`. */
export interface FinalizedArtifact {
	readonly workflow:     WorkflowName;
	readonly renderedMd:   string;
	readonly renderedJson: string;
	readonly artifact:     unknown;
}

/** Validation-aware finalizer. Returns `ValidationResult` on failure
 *  so the caller can prompt the LLM to retry. */
export type FinalizeResult =
	| { readonly ok: true;  readonly finalized: FinalizedArtifact }
	| { readonly ok: false; readonly failure:   ValidationResult };

export async function finalizeArtifact(
	intent:       WorkflowIntent,
	stepOutputs:  Readonly<Record<string, unknown>>,
	runId:        string,
	elapsedMs:    number,
	llmResponse:  Record<string, unknown>,
	/** Run-wide driver id, used ONLY to synthesize a single-element attribution
	 *  when `attribution` is not supplied (the MCP client-driven path, where the
	 *  outer client drove every step). Defaults to `'client'`. NOTE: the scalar
	 *  `meta.model` is RETIRED (S004/sc5) — this label is no longer written to
	 *  meta; it only seeds the fallback attribution. */
	model:        string = 'client',
	/** Per-output model attribution (S004/sc5), captured per step by the daemon
	 *  runner's RoleRouter. When present it is written verbatim to `meta.attribution`;
	 *  when absent, a single-element attribution is synthesized from `model`. */
	attribution?: ArtifactModelAttribution,
	/** The party that authored the artifact: the MCP synthesize phase passes
	 *  `controller`, the daemon workflow run passes `daemon`. Written to
	 *  `meta.authoredBy`; when omitted the output is what it was before the
	 *  field existed. */
	authoredBy?: Party,
): Promise<FinalizeResult> {
	const result = await finalizeByWorkflow(intent, stepOutputs, runId, elapsedMs, llmResponse, model, attribution);
	return authoredBy === undefined ? result : stampAuthor(result, authoredBy);
}

/** Write the author party into a finalized artifact's meta and re-serialize the
 *  json. One place for every workflow: each finalizer builds its own meta, and
 *  the rendered markdown never shows this field. */
function stampAuthor(result: FinalizeResult, authoredBy: Party): FinalizeResult {
	if (!result.ok) return result;
	const artifact = result.finalized.artifact as { meta?: Record<string, unknown> } | null;
	if (typeof artifact !== 'object' || artifact === null || typeof artifact.meta !== 'object' || artifact.meta === null) return result;
	const stamped = { ...artifact, meta: { ...artifact.meta, authoredBy } };
	return { ok: true, finalized: { ...result.finalized, artifact: stamped, renderedJson: JSON.stringify(stamped, null, 2) + '\n' } };
}

async function finalizeByWorkflow(
	intent:       WorkflowIntent,
	stepOutputs:  Readonly<Record<string, unknown>>,
	runId:        string,
	elapsedMs:    number,
	llmResponse:  Record<string, unknown>,
	model:        string,
	attribution?: ArtifactModelAttribution,
): Promise<FinalizeResult> {
	try {
		switch (intent.workflow) {
			case 'stub':         return finalizeStub(intent, stepOutputs, runId, elapsedMs, llmResponse, model, attribution);
			case 'brainstorm':   return finalizeBrainstorm(intent, stepOutputs, runId, elapsedMs, llmResponse, model, attribution);
			case 'issue':        return finalizeIssue(intent, stepOutputs, runId, elapsedMs, llmResponse, model, attribution);
			case 'define':       return await finalizeDefine(intent, stepOutputs, runId, elapsedMs, llmResponse, model, attribution);
			case 'design.epic':  return await finalizeDesignEpic(intent, stepOutputs, runId, elapsedMs, llmResponse, model, attribution);
			case 'design.story': return await finalizeDesignStory(intent, stepOutputs, runId, elapsedMs, llmResponse, model, attribution);
			case 'plan':         return finalizePlan(intent, stepOutputs, runId, elapsedMs, llmResponse, model, attribution);
			case 'tracker.push':
			case 'tracker.sync':
			case 'tracker.post':
				return await finalizeTracker(intent, stepOutputs, runId, elapsedMs, llmResponse, model, attribution);
			default:
				throw new Error(`finalizeArtifact: workflow '${intent.workflow}' not yet supported`);
		}
	} catch (err) {
		// The team gate and a denied tracker call stop the stage as themselves: neither is a malformed body to retry (Story f32c3abf4a55494b/s1).
		if (err instanceof TeamGateRefusedError || isToolDenied(err)) throw err;
		// No Epic anchor: nothing to retry, the work item cannot place its records.
		if (err instanceof MissingAnchorError) return { ok: false, failure: { ok: false, kind: 'schema', message: err.message, retryable: false } };
		// A structural check or renderer threw — almost always because the
		// LLM body slipped past the shape guard with a missing/mistyped nested
		// field (e.g. an array left undefined). Convert it to a RETRYABLE
		// schema failure so the driver re-prompts instead of the whole run
		// aborting on an uncaught TypeError.
		const msg = err instanceof Error ? err.message : String(err);
		return { ok: false, failure: { ok: false, kind: 'schema', message: `finalize threw while rendering/validating the artifact (likely a malformed or incomplete body): ${msg}`, retryable: true } };
	}
}

function finalizeStub(
	intent:      WorkflowIntent,
	_stepOutputs: Readonly<Record<string, unknown>>,
	runId:       string,
	elapsedMs:   number,
	llmResponse: Record<string, unknown>,
	model:       string,
	attribution?: ArtifactModelAttribution,
): FinalizeResult {
	// Basic JSON shape check via runtime guards.
	if (typeof llmResponse !== 'object' || llmResponse === null) {
		return { ok: false, failure: schemaFailure(`synthesizer response is not an object`) };
	}
	const body = (llmResponse as { body?: unknown }).body;
	const citations = (llmResponse as { citations?: unknown }).citations;
	if (!isCitationArray(citations)) {
		return { ok: false, failure: schemaFailure(`citations must be an array of { id, kind, ref }`) };
	}
	const artifact: StubArtifact = {
		meta: {
			workflow:      'stub',
			runId,
			repoPath:      intent.repoPath,
			createdAt:     new Date().toISOString(),
			attribution:   attribution ?? singleModelAttribution(model),
			elapsedMs,
			repoIndexedAt: intent.repoIndexedAt,
			schemaVersion: STUB_SCHEMA_VERSION,
		},
		body:      body as StubArtifact['body'],
		citations,
	};
	if (!isStubArtifact(artifact)) {
		return { ok: false, failure: schemaFailure(`artifact does not match StubArtifact shape`) };
	}
	const renderedBody = renderStubMarkdown(artifact);
	const check = validateBodyAndCitations(artifact, renderedBody);
	if (!check.ok) return { ok: false, failure: check };
	const renderedMd = renderedBody + renderCitationBlock(citations);
	const renderedJson = JSON.stringify(artifact, null, 2) + '\n';
	log.info(
		{ workflow: 'stub', runId, size: renderedMd.length, citations: citations.length },
		'finalizeStub: artifact ready',
	);
	return {
		ok: true,
		finalized: {
			workflow:   'stub',
			renderedMd,
			renderedJson,
			artifact,
		},
	};
}

function schemaFailure(message: string): ValidationResult {
	return { ok: false, kind: 'schema', message };
}

/** A synthesize failure that re-emitting the artifact ALONE cannot fix — it
 *  derives from a fixed step output (a checklist scope-boundary hard-fail), not
 *  the emitted JSON. Always `retryable:false` (a plain re-emit against the
 *  frozen audit is pointless). When `findings` are supplied it is ALSO marked
 *  `correctable` — an automated driver can run a bounded SURGICAL correction
 *  loop (targeted re-emit + re-audit of the corrected content) off the findings
 *  rather than terminate. Called without findings it preserves the historical
 *  terminal behavior every client/MCP-driven call-site relied on. */
function boundaryHardFailure(message: string, findings?: readonly BoundaryFinding[]): ValidationResult {
	return {
		ok: false, kind: 'boundary', message, retryable: false,
		...(findings !== undefined && findings.length > 0 ? { findings, correctable: true } : {}),
	};
}

/** Extract structured `BoundaryFinding`s from the flagged audit results, so the
 *  correction loop gets each item's id + verdict + the auditor's own detail
 *  (evidence/notes) instead of just a comma-joined id list. */
function boundaryFindings(
	failed: ReadonlyArray<{ itemId?: string; verdict?: string; evidence?: string; notes?: string }>,
): BoundaryFinding[] {
	return failed.map(f => ({
		itemId:  f.itemId ?? '',
		verdict: f.verdict === 'ambiguous' ? 'ambiguous' : 'missed',
		detail:  f.evidence ?? f.notes ?? '(no detail supplied by the audit)',
	}));
}

// Kept as an unused import guard: STUB_ARTIFACT_JSON_SCHEMA is
// referenced by the MCP tool descriptions in Phase B; export it
// through this module so consumers only pull from `orchestrator`.
export { STUB_ARTIFACT_JSON_SCHEMA };

// ---------------------------------------------------------------------------
// define workflow
// ---------------------------------------------------------------------------

function defineDecomposer(intent: WorkflowIntent): DecomposerPrompt {
	const systemPrompt = [
		'You are the workflow decomposer for the `define` workflow.',
		'',
		'The `define` workflow always runs the SAME four steps in the SAME order:',
		'  s1: `scope.assess`      — discovery via insrc_analyze_step + new-vs-extend decision + flavor',
		'  s2: `epic.frame`        — problem + non-goals + assumptions + constraints (NEW only; skips on extend)',
		'  s3: `stories.compose`   — Stories with Given/When/Then acceptance criteria (NEW only; skips on extend)',
		'  s4: `checklist.verify`  — audit against the fixed §9 checklist (new) or the extension (extend)',
		'',
		'Emit the plan JSON verbatim. Params are `{}` for every step; the runners read prior step outputs via the executor. Do not deviate.',
	].join('\n');
	const userTurn = `Focus: ${intent.focus}\nRepo: ${intent.repoPath}\nEmit the plan JSON now.`;
	const schema = {
		type: 'object',
		required: ['workflow', 'steps'],
		properties: {
			workflow:  { const: 'define' },
			rationale: { type: 'string' },
			steps: {
				type:     'array',
				minItems: 4,
				maxItems: 4,
				items: {
					type: 'object',
					required: ['id', 'runner', 'params'],
					properties: {
						id:     { type: 'string', pattern: '^s[1-4]$' },
						runner: { enum: ['scope.assess', 'epic.frame', 'stories.compose', 'checklist.verify'] },
						params: { type: 'object' },
						note:   { type: 'string' },
					},
					additionalProperties: false,
				},
			},
		},
		additionalProperties: false,
	} as const;
	return { systemPrompt, userTurn, schema: schema as unknown as Record<string, unknown> };
}

// ---------------------------------------------------------------------------
// brainstorm — turn the converged `elicit` output into a durable SpecArtifact
// (Epic frame-epic-new-pre-workflow-brainstorm, S006 / sc1).
// ---------------------------------------------------------------------------

function brainstormSynthesizer(
	intent:      WorkflowIntent,
	stepOutputs: Readonly<Record<string, unknown>>,
): SynthesizerPrompt {
	const systemPrompt = [
		'You are the synthesizer for the `brainstorm` stage. The single `elicit` step (s1) already',
		'ran the whole convergence conversation and resumed with the CONFIRMED converged output.',
		'Turn that s1 output into a durable SpecArtifact JSON matching the schema below.',
		'',
		'HARD RULES:',
		'- `body.category` MUST equal s1.category verbatim.',
		'- `body.title`: a short (3-8 words), outcome-phrased name for what this delivers, e.g.',
		'  "Anchor standalone features on their LLD". It names the folder the work item lives in, so',
		'  name the SUBJECT — never a preamble about the process ("Fully converged spec ...").',
		'- Split s1.workingStatement into TWO fields: `body.intent` (what the request IS) and',
		'  `body.scopeBoundary` (where it stops / what it deliberately does not cover). Both non-empty.',
		'- `body.decisions` MUST preserve s1.decisions verbatim (same chosen / ruledOut / reason).',
		'- `body.nonGoals` MUST preserve s1.nonGoals verbatim — and it MUST already contain every',
		'  `decisions[].ruledOut` direction (the elicit gate guaranteed this; do not drop any).',
		'- `body.openItems` MUST preserve s1.openItems verbatim (empty on a confirmed spec).',
		'- Do NOT invent facts absent from s1. Do NOT add a category outside s1.category.',
		'- `citations[]` grounds the spec in the elicitation: at least one citation of',
		'  { kind: "step-output", ref: "s1" }. Cite ids as `cN`.',
		PATH_FORM_RULE,
	].join('\n');
	const userTurn = [
		`Focus (the rough idea): ${intent.focus}`,
		'',
		'Step outputs:',
		'```json',
		JSON.stringify(stepOutputs, null, 2),
		'```',
		'',
		'Emit the SpecArtifact JSON now.',
	].join('\n');
	const schema = {
		type: 'object',
		required: ['body', 'citations'],
		properties: {
			body: {
				type: 'object',
				required: ['category', 'intent', 'scopeBoundary', 'nonGoals', 'decisions', 'openItems'],
				properties: {
					title:         { type: 'string', minLength: 1 },
					category:      { enum: ['requirements', 'design', 'implementation', 'testing', 'general'] },
					intent:        { type: 'string', minLength: 1 },
					scopeBoundary: { type: 'string', minLength: 1 },
					nonGoals:      { type: 'array', items: { type: 'string', minLength: 1 } },
					decisions: {
						type: 'array',
						items: {
							type: 'object',
							required: ['chosen', 'ruledOut', 'reason'],
							properties: {
								chosen:   { type: 'string', minLength: 1 },
								ruledOut: { type: 'array', items: { type: 'string', minLength: 1 } },
								reason:   { type: 'string', minLength: 1 },
							},
							additionalProperties: false,
						},
					},
					openItems:     { type: 'array', items: { type: 'string', minLength: 1 } },
				},
				additionalProperties: false,
			},
			citations: {
				type: 'array',
				minItems: 1,
				items: {
					type: 'object',
					required: ['id', 'kind', 'ref'],
					properties: {
						id:         { type: 'string', pattern: '^c\\d+$' },
						kind:       { enum: ['step-output', 'analyze-bundle', 'doc', 'code', 'stakeholder', 'convention', 'prior-artifact'] },
						ref:        { type: 'string', minLength: 1 },
						quotedText: { type: 'string' },
					},
					additionalProperties: false,
				},
			},
		},
		additionalProperties: false,
	} as const;
	return { systemPrompt, userTurn, schema: schema as unknown as Record<string, unknown> };
}

function finalizeBrainstorm(
	intent:      WorkflowIntent,
	_stepOutputs: Readonly<Record<string, unknown>>,
	runId:       string,
	elapsedMs:   number,
	llmResponse: Record<string, unknown>,
	model:       string,
	attribution?: ArtifactModelAttribution,
): FinalizeResult {
	if (typeof llmResponse !== 'object' || llmResponse === null) {
		return { ok: false, failure: schemaFailure(`synthesizer response is not an object`) };
	}
	const body      = (llmResponse as { body?: unknown }).body;
	const citations = (llmResponse as { citations?: unknown }).citations;
	if (!isSpecBody(body)) {
		return { ok: false, failure: schemaFailure(`body does not match SpecArtifactBody shape (needs non-empty category/intent/scopeBoundary + string arrays)`) };
	}
	if (!isSpecCitationArray(citations)) {
		return { ok: false, failure: schemaFailure(`citations must be an array of { id, kind, ref }`) };
	}
	// Fork-integrity invariant (defense in depth — the elicit `ruled-out-not-
	// recorded` gate already enforces this at convergence): every ruled-out
	// direction must survive into the spec's non-goals, so a rejected option is
	// never silently dropped from the durable record (sc1, c32).
	const nonGoalSet = new Set(body.nonGoals);
	const dropped: string[] = [];
	for (const d of body.decisions) {
		for (const r of d.ruledOut) {
			if (!nonGoalSet.has(r)) dropped.push(r);
		}
	}
	if (dropped.length > 0) {
		return { ok: false, failure: { ok: false, kind: 'schema', message: 'ruled-out directions missing from nonGoals', details: dropped } };
	}
	// A SpecArtifact is not Epic-scoped — it mints its OWN run-derived identity.
	const specHash = computeEpicHash(runId);
	const slug     = headLabel(body.title, intent.focus);
	const specCreatedAt = new Date().toISOString();
	const artifact: SpecArtifact = {
		meta: {
			workflow:      'brainstorm',
			runId,
			repoPath:      intent.repoPath,
			createdAt:     specCreatedAt,
			epicCreatedAt: stampRootAnchor(intent.repoPath, specHash, specCreatedAt),
			attribution:   attribution ?? singleModelAttribution(model),
			elapsedMs,
			repoIndexedAt: intent.repoIndexedAt,
			schemaVersion: SPEC_SCHEMA_VERSION,
			specHash,
			epicSlug:      slug,
		},
		body,
		citations,
	};
	const renderedBody = renderSpecMarkdown(artifact);
	const check = validateBodyAndCitations(artifact, renderedBody);
	if (!check.ok) return { ok: false, failure: check };
	const renderedMd = renderedBody + renderCitationBlock(citations);
	const renderedJson = JSON.stringify(artifact, null, 2) + '\n';
	log.info(
		{ workflow: 'brainstorm', runId, size: renderedMd.length, citations: citations.length, decisions: body.decisions.length },
		'finalizeBrainstorm: SpecArtifact ready',
	);
	return {
		ok: true,
		finalized: {
			workflow:   'brainstorm',
			renderedMd,
			renderedJson,
			artifact,
		},
	};
}

// ---------------------------------------------------------------------------
// issue — the first stage of the bugfix flow: capture the defect record into a
// durable IssueArtifact (single source for the chain + the GitHub issue body).
// (Epic add-bugfix-triage-category-insrc-framework, S002 / sc2.)
// ---------------------------------------------------------------------------

/** Decomposer for the `issue` stage. A fixed two-step plan: capture then audit
 *  (mirrors the define/design multi-step-ending-in-checklist.verify idiom). */
function issueDecomposer(intent: WorkflowIntent): DecomposerPrompt {
	const systemPrompt = [
		'You are the workflow decomposer for the `issue` stage (the first stage of a bugfix).',
		'',
		'Emit a plan with EXACTLY two steps IN ORDER:',
		'  s1 runner `issue.capture`    — capture the defect (reproduction, root cause, fix intent).',
		'  s2 runner `checklist.verify` — audit the captured record.',
		'',
		'The plan must satisfy the schema below. Do not add or reorder steps.',
	].join('\n');
	const userTurn = `Defect (the bugfix focus): ${intent.focus}\nRepo: ${intent.repoPath}\nEmit the plan JSON now.`;
	const schema = {
		type: 'object',
		required: ['workflow', 'steps'],
		properties: {
			workflow:  { const: 'issue' },
			rationale: { type: 'string' },
			steps: {
				type:     'array',
				minItems: 2,
				maxItems: 2,
				items: {
					type: 'object',
					required: ['id', 'runner', 'params'],
					properties: {
						id:     { type: 'string', pattern: '^s[1-2]$' },
						runner: { enum: ['issue.capture', 'checklist.verify'] },
						params: { type: 'object' },
						note:   { type: 'string' },
					},
					additionalProperties: false,
				},
			},
		},
		additionalProperties: false,
	} as const;
	return { systemPrompt, userTurn, schema: schema as unknown as Record<string, unknown> };
}

/** Synthesizer for the `issue` stage: turn the s1 capture (+ s2 audit) into a
 *  durable IssueArtifact body — the defect prose ONLY (k4). */
function issueSynthesizer(
	intent:      WorkflowIntent,
	stepOutputs: Readonly<Record<string, unknown>>,
): SynthesizerPrompt {
	const systemPrompt = [
		'You are the synthesizer for the `issue` stage. The s1 `issue.capture` step already assembled the',
		'defect record and s2 `checklist.verify` audited it. Turn the s1 capture into a durable IssueArtifact',
		'JSON matching the schema below.',
		'',
		'HARD RULES:',
		'- `body` carries ONLY the defect prose: `title`, `reproduction`, `rootCause`, `fixIntent` — the exact',
		'  content that becomes the GitHub issue body — plus, when s1 has it, `designImpact` copied verbatim.',
		'  Preserve the s1 wording; do NOT add routing/linking metadata (magnitude, parent) to the body.',
		'- `fixIntent` stays INTENT-only (what the correction does), never the implementation/diff.',
		'- Do NOT invent facts absent from s1. `citations[]` preserves the s1 citations (at least one); ids are `cN`.',
		PATH_FORM_RULE,
	].join('\n');
	const userTurn = [
		`Defect (the bugfix focus): ${intent.focus}`,
		'',
		'Step outputs:',
		'```json',
		JSON.stringify(stepOutputs, null, 2),
		'```',
		'',
		'Emit the IssueArtifact JSON now.',
	].join('\n');
	const schema = {
		type: 'object',
		required: ['body', 'citations'],
		properties: {
			body: {
				type: 'object',
				required: ['title', 'reproduction', 'rootCause', 'fixIntent'],
				properties: {
					title:        { type: 'string', minLength: 1 },
					reproduction: { type: 'string', minLength: 1 },
					rootCause:    { type: 'string', minLength: 1 },
					fixIntent:    { type: 'string', minLength: 1 },
					designImpact: {
								type: 'array',
								items: {
									type: 'object',
									additionalProperties: false,
									required: ['artifactId', 'change'],
									properties: {
										artifactId: { type: 'string', pattern: '^(HLD|LLD|DEF)-' },
										change:     { type: 'string', minLength: 1 },
									},
								},
							},
				},
				additionalProperties: false,
			},
			citations: {
				type: 'array',
				minItems: 1,
				items: {
					type: 'object',
					required: ['id', 'kind', 'ref'],
					properties: {
						id:         { type: 'string', pattern: '^c\\d+$' },
						kind:       { enum: ['step-output', 'analyze-bundle', 'doc', 'code', 'stakeholder', 'convention', 'prior-artifact'] },
						ref:        { type: 'string', minLength: 1 },
						quotedText: { type: 'string' },
					},
					additionalProperties: false,
				},
			},
		},
		additionalProperties: false,
	} as const;
	return { systemPrompt, userTurn, schema: schema as unknown as Record<string, unknown> };
}

function finalizeIssue(
	intent:      WorkflowIntent,
	stepOutputs: Readonly<Record<string, unknown>>,
	runId:       string,
	elapsedMs:   number,
	llmResponse: Record<string, unknown>,
	model:       string,
	attribution?: ArtifactModelAttribution,
): FinalizeResult {
	if (typeof llmResponse !== 'object' || llmResponse === null) {
		return { ok: false, failure: schemaFailure(`synthesizer response is not an object`) };
	}
	let body        = (llmResponse as { body?: unknown }).body;
	const citations = (llmResponse as { citations?: unknown }).citations;
	// Story e1bfe4a4 s3: the design records the fix changes come from the s1 capture, never from the synthesizer, so
	// a synthesis that drops or rewrites them cannot lose them; an invalid captured list fails the run.
	const captured = (stepOutputs['s1'] as { designImpact?: unknown } | undefined)?.designImpact;
	if (captured !== undefined && !isDesignImpact(captured)) {
		return { ok: false, failure: schemaFailure(`s1 designImpact must be a list of { artifactId: an HLD, LLD or DEF id, change }`) };
	}
	if (typeof body === 'object' && body !== null) {
		const { designImpact: _dropped, ...prose } = body as Record<string, unknown>;
		void _dropped;
		body = captured !== undefined && captured.length > 0 ? { ...prose, designImpact: captured } : prose;
	}
	if (!isIssueBody(body)) {
		return { ok: false, failure: schemaFailure(`body does not match IssueArtifactBody shape (needs non-empty title/reproduction/rootCause/fixIntent; an optional designImpact is a list of { artifactId: an HLD, LLD or DEF id, change })`) };
	}
	if (!isIssueCitationArray(citations)) {
		return { ok: false, failure: schemaFailure(`citations must be an array of { id, kind, ref }`) };
	}
	// An IssueArtifact heads the bugfix flow — it mints its OWN run-derived
	// identity (like a SpecArtifact), and is a standalone work item until the
	// s3 locator stamps meta.parentRef.
	const issueHash = computeEpicHash(runId);
	const slug      = headLabel(body.title, intent.focus);
	const magnitude = intent.params['magnitude'];
	const kind      = intent.params['kind'];
	if (kind !== undefined && !isIssueKind(kind)) {
		return { ok: false, failure: schemaFailure(`params.kind must be 'defect' or 'change' (got ${JSON.stringify(kind)})`) };
	}
	const issueCreatedAt = new Date().toISOString();
	const artifact: IssueArtifact = {
		meta: {
			workflow:      'issue',
			runId,
			repoPath:      intent.repoPath,
			createdAt:     issueCreatedAt,
			epicCreatedAt: stampRootAnchor(intent.repoPath, issueHash, issueCreatedAt),
			attribution:   attribution ?? singleModelAttribution(model),
			elapsedMs,
			repoIndexedAt: intent.repoIndexedAt,
			schemaVersion: ISSUE_SCHEMA_VERSION,
			issueHash,
			epicSlug:      slug,
			standalone:    true,
			...(magnitude === 'small' || magnitude === 'sized' ? { magnitude } : {}),
			...(kind !== undefined ? { kind } : {}),
		},
		body,
		citations,
	};
	const renderedBody = renderIssueMarkdown(artifact);
	const check = validateBodyAndCitations(artifact, renderedBody);
	if (!check.ok) return { ok: false, failure: check };
	const renderedMd = renderedBody + renderCitationBlock(citations);
	const renderedJson = JSON.stringify(artifact, null, 2) + '\n';
	log.info(
		{ workflow: 'issue', runId, size: renderedMd.length, citations: citations.length },
		'finalizeIssue: IssueArtifact ready',
	);
	return {
		ok: true,
		finalized: {
			workflow:   'issue',
			renderedMd,
			renderedJson,
			artifact,
		},
	};
}

function defineSynthesizer(
	intent:      WorkflowIntent,
	stepOutputs: Readonly<Record<string, unknown>>,
): SynthesizerPrompt {
	// EXTEND branch: the scope decision + new Story already live in s1;
	// the framework executes the extension deterministically in finalize.
	// The synthesize turn is a cheap acknowledgement — the LLM does not
	// reconstruct any artifact (there is no s2/s3 on the extend path).
	if (defineDecisionOf(stepOutputs) === 'extend') {
		return {
			systemPrompt: [
				'You are the synthesizer for the `define` workflow (EXTEND branch).',
				'',
				'The scope classifier (s1 `scope.assess`) already decided this ask EXTENDS an existing Epic',
				'and composed the new Story. The framework will append the Story to that Epic, propose the HLD',
				'`storyBoundary.addStory` amendment, and write the ExtendArtifact deterministically — you do NOT',
				'reconstruct anything here.',
				'',
				'Emit exactly `{ "acknowledged": true }`.',
			].join('\n'),
			userTurn: 'Emit `{ "acknowledged": true }` now.',
			schema: {
				type: 'object',
				required: ['acknowledged'],
				properties: { acknowledged: { const: true } },
				additionalProperties: false,
			} as unknown as Record<string, unknown>,
		};
	}
	const systemPrompt = [
		'You are the synthesizer for the `define` workflow.',
		'',
		'Read s1 (context) + s2 (Epic) + s3 (Stories) + s4 (checklist verdict) and emit a DefineArtifact JSON matching the schema below.',
		'',
		'HARD RULES:',
		'- `body.problem` MUST be verbatim from s2.problem.',
		'- `body.constraints` MUST be verbatim from s2.constraints (same ids, same sources).',
		'- `body.stories` MUST preserve s3 Stories verbatim.',
		'- `citations[]` MUST be the UNION of s2.citations + s3.citations, de-duplicated by id. No new citation ids invented at this step.',
		PATH_FORM_RULE,
		'- `openQuestions` is populated from s4 verdict: every `missed`/`ambiguous` result (except the sb1/sb2/sb3 hard-fail items — those fail the whole synthesize) becomes an open question phrased as "Item <itemId>: <notes|verdict>".',
		'- `body.flavor` matches s1.flavor exactly.',
		'- `body.title`: a short (3-8 words), outcome-phrased name for what this delivers, e.g.',
		'  "Anchor standalone features on their LLD". It names the folder the work item lives in, so',
		'  name the SUBJECT — never a preamble about the process ("Fully converged spec ...").',
		'- `body.summary` MUST be carried verbatim from s2.summary when s2 emitted one (a `{ prose, audience? }` object). Omit `body.summary` when s2 has none — do NOT invent it.',
		'- Do NOT emit `functionalDefinition` (or any FR ids) in the body: the framework assembles the functional-definition record from the FR statements elicited in s2/s3 and mints its stable ids deterministically after this step.',
	].join('\n');
	const userTurn = [
		`Focus: ${intent.focus}`,
		'',
		'Step outputs:',
		'```json',
		JSON.stringify(stepOutputs, null, 2),
		'```',
		'',
		'Emit the DefineArtifact JSON now.',
	].join('\n');
	const schema = {
		type: 'object',
		required: ['body', 'citations'],
		properties: {
			body: {
				type: 'object',
				required: ['flavor', 'problem', 'nonGoals', 'assumptions', 'constraints', 'stories', 'openQuestions'],
				properties: {
					summary: {
						type: 'object',
						required: ['prose'],
						additionalProperties: false,
						properties: {
							prose:    { type: 'string', minLength: 1 },
							audience: { enum: ['business', 'product'] },
						},
					},
					title:        { type: 'string', minLength: 1 },
					flavor:       { enum: ['enhancement', 'new-capability'] },
					problem:      { type: 'string', minLength: 20 },
					nonGoals:     { type: 'array' },
					assumptions:  { type: 'array' },
					constraints:  { type: 'array' },
					stories:      { type: 'array', minItems: 1 },
					openQuestions: { type: 'array', items: { type: 'string' } },
				},
				additionalProperties: false,
			},
			citations: {
				type: 'array',
				minItems: 1,
				items: {
					type: 'object',
					required: ['id', 'kind', 'ref'],
					properties: {
						id:         { type: 'string', pattern: '^c\\d+$' },
						kind:       { enum: ['step-output', 'analyze-bundle', 'doc', 'code', 'stakeholder', 'convention', 'prior-artifact'] },
						ref:        { type: 'string', minLength: 1 },
						quotedText: { type: 'string' },
					},
					additionalProperties: false,
				},
			},
		},
		additionalProperties: false,
	} as const;
	return { systemPrompt, userTurn, schema: schema as unknown as Record<string, unknown> };
}

// ---------------------------------------------------------------------------
// scope.assess (s1) output shape + new-vs-extend branch
// ---------------------------------------------------------------------------

interface ScopeAssessOutput {
	readonly decision: 'new' | 'extend';
	readonly scope?:   ExtendScope;
	readonly notify?:  string;
	readonly evidence?: readonly { readonly kind?: string; readonly ref?: string; readonly quote?: string }[];
	readonly target?:  { readonly epicHash?: string; readonly epicSlug?: string };
	readonly newStory?: {
		readonly title?:     string;
		readonly userValue?: string;
		readonly acceptanceCriteria?: readonly { readonly given?: string; readonly when?: string; readonly then?: string }[];
	};
	readonly analyzeBundles?: unknown;
}

/** Read the s1 scope decision (default `new`). */
function defineDecisionOf(stepOutputs: Readonly<Record<string, unknown>>): 'new' | 'extend' {
	const s1 = stepOutputs['s1'] as { decision?: string } | undefined;
	return s1?.decision === 'extend' ? 'extend' : 'new';
}

/** Persist the s1 analyze bundles (keyed by Epic hash) so the later
 *  design phase can reuse the exploration instead of re-running analyze.
 *  Best-effort: a cache-write failure never aborts the workflow. */
function persistScopeAnalyzeCache(epicHash: string, bundles: unknown): void {
	if (bundles === undefined) return;
	try {
		// raw-write: the scope-analyze cache is a scratch file, not an artifact.
		writeAtomic(scopeAnalyzeCachePath(epicHash), JSON.stringify({ epicHash, analyzeBundles: bundles }, null, 2) + '\n');
	} catch { /* cache is best-effort */ }
}

/** An FR statement as elicited (statement + optional rationale, NO id/scope). */
interface FrStatement { readonly statement?: unknown; readonly rationale?: unknown }

/**
 * S001 back-fill: assemble the functional-definition record from the FR
 * STATEMENTS elicited in s2 (`epic.frame`, doc-level) + s3 (`stories.compose`,
 * per-story). Ids are MINTED here — off the model — via `RequirementIds.mint` in a fixed
 * order (doc-level first by emission order, then per-story in story order), so
 * they stay stable + sequence-numbered (S001's guarantee). Scope/itemRef are
 * inferred from the elicitation site, so a per-item FR can never carry a
 * dangling itemRef. Returns `{}` when no FRs were elicited (absent-safe), `{ fd }`
 * for a validated record, or `{ error }` when the assembled record fails
 * `validateFunctionalDefinition`.
 */
export function assembleFunctionalDefinition(
	stepOutputs:  Readonly<Record<string, unknown>>,
	stories:      readonly { readonly id: string }[],
	epicHash:     string,
	createdAtISO: string,
): { fd?: FunctionalDefinition; error?: string } {
	const clean = (v: unknown): string | undefined =>
		typeof v === 'string' && v.trim().length > 0 ? v : undefined;
	const reqs: FunctionalRequirement[] = [];
	// Doc-level FRs from s2 (epic.frame).
	const s2 = stepOutputs['s2'] as { functionalRequirements?: readonly FrStatement[] } | undefined;
	let docOrd = 0;
	for (const fr of s2?.functionalRequirements ?? []) {
		const statement = clean(fr.statement);
		if (statement === undefined) continue;
		docOrd += 1;
		const rationale = clean(fr.rationale);
		reqs.push({
			id:        RequirementIds.mint(epicHash, createdAtISO, docOrd),
			statement,
			scope:     'doc',
			...(rationale !== undefined ? { rationale } : {}),
		});
	}
	// Per-story FRs from s3 (stories.compose); ordinal restarts per story (the
	// `S<nnn>` segment disambiguates), itemRef = the story id.
	const s3 = stepOutputs['s3'] as { stories?: readonly { id?: unknown; functionalRequirements?: readonly FrStatement[] }[] } | undefined;
	for (const story of s3?.stories ?? []) {
		const storyId = clean(story.id);
		if (storyId === undefined) continue;
		let itemOrd = 0;
		for (const fr of story.functionalRequirements ?? []) {
			const statement = clean(fr.statement);
			if (statement === undefined) continue;
			itemOrd += 1;
			const rationale = clean(fr.rationale);
			reqs.push({
				id:        RequirementIds.mint(epicHash, createdAtISO, itemOrd, storyId),
				statement,
				scope:     'item',
				itemRef:   storyId,
				...(rationale !== undefined ? { rationale } : {}),
			});
		}
	}
	if (reqs.length === 0) return {};
	const fd: FunctionalDefinition = { requirements: reqs };
	const err = validateFunctionalDefinition(fd, new Set(stories.map(s => s.id)));
	if (err !== null) return { error: `functionalDefinition assembly invalid: ${err}` };
	return { fd };
}

async function finalizeDefine(
	intent:      WorkflowIntent,
	stepOutputs: Readonly<Record<string, unknown>>,
	runId:       string,
	elapsedMs:   number,
	llmResponse: Record<string, unknown>,
	model:       string,
	attribution?: ArtifactModelAttribution,
): Promise<FinalizeResult> {
	if (defineDecisionOf(stepOutputs) === 'extend') {
		return await finalizeDefineExtend(intent, stepOutputs, runId, elapsedMs, model);
	}
	if (typeof llmResponse !== 'object' || llmResponse === null) {
		return { ok: false, failure: schemaFailure(`synthesizer response is not an object`) };
	}
	const body      = (llmResponse as { body?: unknown }).body;
	const citations = (llmResponse as { citations?: unknown }).citations;
	if (!isDefineBody(body)) {
		return { ok: false, failure: schemaFailure(`body does not match DefineBody shape`) };
	}
	if (!isDefineCitationArray(citations)) {
		return { ok: false, failure: schemaFailure(`citations must be an array of { id, kind, ref }`) };
	}
	// scope-boundary hard-fail from s4
	const s4 = stepOutputs['s4'] as { results?: Array<{ itemId?: string; verdict?: string; evidence?: string; notes?: string }> } | undefined;
	if (s4 !== undefined && Array.isArray(s4.results)) {
		const boundaryIds = new Set(['sb1', 'sb2', 'sb3']);
		const failed = s4.results.filter(r =>
			r.itemId !== undefined && boundaryIds.has(r.itemId) &&
			(r.verdict === 'missed' || r.verdict === 'ambiguous'),
		);
		if (failed.length > 0) {
			const items = failed.map(f => f.itemId).join(', ');
			return { ok: false, failure: boundaryHardFailure(`s4 scope-boundary hard-fail on: ${items}`, boundaryFindings(failed)) };
		}
	}
	// Cross-artifact invariants: dependency DAG + constraint coverage.
	const dagIssues = checkStoryDependencyGraph(body.stories);
	if (dagIssues.length > 0) {
		return { ok: false, failure: { ok: false, kind: 'schema', message: 'Story dependency graph invalid', details: dagIssues } };
	}
	const coverageIssues = checkConstraintCoverage(body);
	if (coverageIssues.length > 0) {
		return { ok: false, failure: { ok: false, kind: 'schema', message: 'Constraint coverage broken', details: coverageIssues } };
	}
	// Every Define artifact mints the canonical Epic hash (deterministic
	// from the runId minted at start-time) + carries the display slug
	// derived from the focus. Both flow through the meta so downstream
	// workflows can look up their Epic by hash and display the slug.
	const epicHash = computeEpicHash(runId);
	const epicSlug = headLabel(body.title, intent.focus);
	// Provenance (S008/ac3): when this Epic was seeded from an approved spec, the
	// start params carry its specHash — stamp it so the Epic identifies its
	// source. Absent on a plain-focus run (ac4).
	const seededFromSpec = typeof intent.params['specHash'] === 'string' && intent.params['specHash'].length > 0
		? intent.params['specHash'] as string
		: undefined;
	// createdAt is the mint input for FR ids (below) AND the meta stamp — compute once.
	const createdAt = new Date().toISOString();
	// S001 back-fill: assemble the functional-definition record from the FR
	// statements elicited in s2/s3, minting stable ids off the model here.
	const frAssembly = assembleFunctionalDefinition(stepOutputs, body.stories, epicHash, createdAt);
	if (frAssembly.error !== undefined) {
		return { ok: false, failure: schemaFailure(frAssembly.error) };
	}
	const finalBody = frAssembly.fd !== undefined
		? { ...body, functionalDefinition: frAssembly.fd }
		: body;
	const artifact: DefineArtifact = {
		meta: {
			workflow:      'define',
			runId,
			repoPath:      intent.repoPath,
			createdAt,
			epicCreatedAt: stampRootAnchor(intent.repoPath, epicHash, createdAt),
			attribution:   attribution ?? singleModelAttribution(model),
			elapsedMs,
			repoIndexedAt: intent.repoIndexedAt,
			schemaVersion: DEFINE_SCHEMA_VERSION,
			epicHash,
			epicSlug,
			...(seededFromSpec !== undefined ? { seededFromSpec } : {}),
		},
		body: finalBody,
		citations,
	};
	const renderedBody = renderDefineMarkdown(artifact);
	const check = validateBodyAndCitations(artifact, renderedBody);
	if (!check.ok) return { ok: false, failure: check };
	// sc3 (S002): the renderer now emits a numbered References section in-body
	// (no separate renderCitationBlock append).
	const renderedMd = renderedBody;
	const renderedJson = JSON.stringify(artifact, null, 2) + '\n';
	// Cache the s1 analyze bundles for the design phase to reuse.
	persistScopeAnalyzeCache(epicHash, (stepOutputs['s1'] as ScopeAssessOutput | undefined)?.analyzeBundles);
	log.info(
		{ workflow: 'define', runId, size: renderedMd.length, citations: citations.length, stories: body.stories.length },
		'finalizeDefine: artifact ready',
	);
	return {
		ok: true,
		finalized: {
			workflow:   'define',
			renderedMd,
			renderedJson,
			artifact,
		},
	};
}

/** EXTEND branch of `define`: deterministically append the new Story to
 *  the target Epic's Define, propose the HLD `storyBoundary.addStory`
 *  amendment, and emit an ExtendArtifact. All validation returns happen
 *  BEFORE any side effect, so a retryable failure never leaves a partial
 *  write behind. */
async function finalizeDefineExtend(
	intent:      WorkflowIntent,
	stepOutputs: Readonly<Record<string, unknown>>,
	runId:       string,
	elapsedMs:   number,
	model:       string,
	attribution?: ArtifactModelAttribution,
): Promise<FinalizeResult> {
	const s1 = stepOutputs['s1'] as ScopeAssessOutput | undefined;
	if (s1 === undefined || s1.decision !== 'extend') {
		return { ok: false, failure: schemaFailure(`extend finalize requires s1.decision='extend'`) };
	}
	const epicHash = s1.target?.epicHash;
	if (typeof epicHash !== 'string' || !/^[0-9a-f]{16}$/.test(epicHash)) {
		return { ok: false, failure: schemaFailure(`extend requires s1.target.epicHash (16-hex); got '${epicHash ?? ''}'`) };
	}
	const ns = s1.newStory;
	if (ns === undefined || typeof ns.title !== 'string' || typeof ns.userValue !== 'string' ||
		!Array.isArray(ns.acceptanceCriteria) || ns.acceptanceCriteria.length === 0) {
		return { ok: false, failure: schemaFailure(`extend requires s1.newStory with title, userValue, and >=1 acceptanceCriteria`) };
	}
	// s4 scope-boundary hard-fail — a solution-leaking newStory is refused
	// (same contract as the new branch's sb* items).
	const s4 = stepOutputs['s4'] as { results?: Array<{ itemId?: string; verdict?: string; evidence?: string; notes?: string }> } | undefined;
	if (s4 !== undefined && Array.isArray(s4.results)) {
		const boundaryIds = new Set(['sb1', 'sb2', 'sb3']);
		const failed = s4.results.filter(r =>
			r.itemId !== undefined && boundaryIds.has(r.itemId) &&
			(r.verdict === 'missed' || r.verdict === 'ambiguous'),
		);
		if (failed.length > 0) {
			return { ok: false, failure: boundaryHardFailure(`s4 scope-boundary hard-fail on: ${failed.map(f => f.itemId).join(', ')}`, boundaryFindings(failed)) };
		}
	}
	// Target Epic must exist + be approved; its design (HLD) must exist +
	// be approved so the amendment has a base to attach to.
	let define: DefineArtifact;
	let baseHld: HldArtifact;
	try {
		define = requireApprovedEpic(intent.repoPath, epicHash);
		requireApprovedHld(intent.repoPath, epicHash);   // asserts approval
		baseHld = readBaseHld(intent.repoPath, epicHash); // base runId for the amendment
	} catch (e) {
		return { ok: false, failure: schemaFailure(`extend target invalid: ${(e as Error).message}`) };
	}
	// The Epic's anchor is needed by the extend record: resolve it now, before the Define is appended to, an
	// amendment is proposed or anything is cached, so a work item with none changes nothing.
	const epicCreatedAt = requireEpicAnchor(intent.repoPath, epicHash);
	const epicSlug = define.meta.epicSlug ?? s1.target?.epicSlug ?? epicHash;
	const storyId  = nextStoryId(define);
	// nextStoryId mints an unused id, so this cannot fire today; it keeps the order true (every validation before the gate) if the id source changes.
	if (define.body.stories.some(s => s.id === storyId)) {
		return { ok: false, failure: schemaFailure(`extend target invalid: Story '${storyId}' already exists in Epic '${epicHash}'`) };
	}
	// Team gate (Story f32c3abf4a55494b/s1): an extend changes the Epic's Define, which may be in signoff. Every validation above has passed, so
	// the gate is asked only for a request that would otherwise write; a refusal throws before the Story, the amendment or the EXT record.
	await assertMayReviseDraft(intent.repoPath, { unit: 'epic', repoPath: intent.repoPath, epicHash }, 'DEF', 'define');
	const story: DefineStory = {
		id:        storyId,
		title:     ns.title,
		userValue: ns.userValue,
		acceptanceCriteria: ns.acceptanceCriteria.map((ac, i) => ({
			id:              `ac${i + 1}`,
			given:           ac.given ?? '',
			when:            ac.when ?? '',
			then:            ac.then ?? '',
			operationalizes: [],
		})),
	};
	const evidence: ExtendEvidence[] = (s1.evidence ?? [])
		.filter((e): e is { kind?: string; ref?: string; quote?: string } => typeof e === 'object' && e !== null)
		.map(e => ({
			kind: typeof e.kind === 'string' ? e.kind : 'ref',
			ref:  typeof e.ref === 'string' ? e.ref : '',
			...(typeof e.quote === 'string' ? { quote: e.quote } : {}),
		}))
		.filter(e => e.ref.length > 0);
	const citations: Citation[] = evidence.map((e, i) => ({
		id:   `c${i + 1}`,
		kind: (e.kind === 'doc' || e.kind === 'code') ? e.kind : 'analyze-bundle',
		ref:  e.ref,
		...(e.quote !== undefined ? { quotedText: e.quote } : {}),
	}));
	const scope: ExtendScope = s1.scope ?? 'S';
	const notify = typeof s1.notify === 'string' && s1.notify.length > 0
		? s1.notify
		: `Extends Epic \`${epicSlug}\` — building on existing docs + code; no new Epic created.`;

	// ---- side effects (past every validation return) ----
	const nextDefine = appendStoryToDefine(intent.repoPath, epicHash, story);
	void nextDefine;
	const amendmentId = nextAmendmentId(intent.repoPath, epicHash);
	const amendmentRec: AmendmentRecord = {
		id:           amendmentId,
		epicHash,
		epicSlug,
		hldBaseRunId: baseHld.meta.runId,
		amendment: {
			type:     'storyBoundary.addStory',
			storyId,
			internal: `Private implementation of ${storyId}: ${story.title}`,
		},
		rationale: notify,
		citations,
		proposedBy: { workflow: 'define', runId, storyId, stepId: 'scope.assess' },
		proposedAt: new Date().toISOString(),
		status:     'pending',
	};
	await proposeAmendment(intent.repoPath, amendmentRec);
	persistScopeAnalyzeCache(epicHash, s1.analyzeBundles);

	const artifact: ExtendArtifact = {
		meta: {
			workflow:      'define',
			runId,
			repoPath:      intent.repoPath,
			createdAt:     new Date().toISOString(),
			// Work-item folder anchor (sc2): an extend Story belongs to the parent
			// Epic, so its folder is keyed on the Epic's define createdAt.
			epicCreatedAt: epicCreatedAt,
			attribution:   attribution ?? singleModelAttribution(model),
			elapsedMs,
			repoIndexedAt: intent.repoIndexedAt,
			schemaVersion: EXTEND_SCHEMA_VERSION,
			epicHash,
			epicSlug,
			storyId,
		},
		body: {
			scope,
			notify,
			addedStory:  story,
			amendmentId,
			evidence,
			nextAction: {
				command: `insrc_workflow_step phase=start workflow=design.story params={"epicHash":"${epicHash}","storyId":"${storyId}"}`,
				description: `Approve the HLD amendment (\`${amendmentId}\`) and the updated Epic, then run \`design.story\` for the new Story \`${storyId}\` to produce its LLD.`,
			},
		},
		citations,
	};
	const renderedMd   = renderExtendMarkdown(artifact);
	const renderedJson = JSON.stringify(artifact, null, 2) + '\n';
	log.info(
		{ workflow: 'define', runId, epicHash, storyId, amendmentId },
		'finalizeDefineExtend: extend executed — Story appended, amendment proposed',
	);
	return {
		ok: true,
		finalized: {
			workflow:   'define',
			renderedMd,
			renderedJson,
			artifact,
		},
	};
}

// ---------------------------------------------------------------------------
// design.epic (HLD) workflow
// ---------------------------------------------------------------------------

function designEpicDecomposer(intent: WorkflowIntent): DecomposerPrompt {
	const epicHash = requireEpicHash(intent);
	const systemPrompt = [
		'You are the workflow decomposer for the `design.epic` (HLD) workflow.',
		'',
		'The HLD workflow always runs the SAME six steps in the SAME order:',
		'  s1: `context.assemble`       — analyze bundles at whole-Epic scope',
		'  s2: `alternatives.enumerate` — 2-4 framework alternatives',
		'  s3: `alternatives.judge`     — score against Epic constraints',
		'  s4: `framework.write`        — chosen framework + shared contracts + Story boundaries',
		'  s5: `rollout.overview`       — phases + risky bits',
		'  s6: `checklist.verify`       — audit against HLD checklist',
		'',
		'Params are `{}` on every step; the runners read prior step outputs via the executor.',
	].join('\n');
	const userTurn = `Focus: ${intent.focus}\nEpic hash: ${epicHash}\nEmit the plan JSON now.`;
	const schema = {
		type: 'object',
		required: ['workflow', 'steps'],
		properties: {
			workflow:  { const: 'design.epic' },
			rationale: { type: 'string' },
			steps: {
				type:     'array',
				minItems: 6,
				maxItems: 6,
				items: {
					type: 'object',
					required: ['id', 'runner', 'params'],
					properties: {
						id:     { type: 'string', pattern: '^s[1-6]$' },
						runner: { enum: ['context.assemble', 'alternatives.enumerate', 'alternatives.judge', 'framework.write', 'rollout.overview', 'checklist.verify'] },
						params: { type: 'object' },
						note:   { type: 'string' },
					},
					additionalProperties: false,
				},
			},
		},
		additionalProperties: false,
	} as const;
	return { systemPrompt, userTurn, schema: schema as unknown as Record<string, unknown> };
}

function designEpicSynthesizer(
	intent:      WorkflowIntent,
	stepOutputs: Readonly<Record<string, unknown>>,
): SynthesizerPrompt {
	const systemPrompt = [
		'You are the synthesizer for the `design.epic` (HLD) workflow.',
		'',
		'Read s1..s6 outputs and emit an HldArtifact JSON matching the schema below.',
		'',
		'HARD RULES:',
		'- `body.frameworkSummary`, `architectureShape`, `sharedContracts`, `storyBoundaries`, `nonFunctional` MUST be verbatim from s4.',
		'- `body.rolloutOverview` MUST be verbatim from s5.',
		'- `body.summary` MUST be carried verbatim from s4.summary when s4 emitted one (a `{ prose, audience? }` object). Omit it when s4 has none.',
		'- `body.alternativesConsidered` MUST include EVERY alternative from s2, with each loser carrying a `reasonRejected` line pulled from s3.',
		'- `body.chosenAlternative` MUST equal s3.winnerId.',
		'- `body.openQuestions` collects every `missed`/`ambiguous` verdict from s6 that is NOT a scope-boundary item (sbdry1..sbdry4 hard-fail those instead).',
		ER_CONTENT_GATE_RULE,
		UX_CONTENT_GATE_RULE,
		SEQUENCE_CONTENT_GATE_RULE,
		COMPONENT_CONTENT_GATE_RULE,
		'- `citations[]` MUST reference analyze bundles from s1 for every module/api name that appears in the framework body.',
		PATH_FORM_RULE,
	].join('\n');
	const userTurn = [
		`Focus: ${intent.focus}`,
		'',
		'Step outputs:',
		'```json',
		JSON.stringify(stepOutputs, null, 2),
		'```',
		'',
		'Emit the HldArtifact JSON now.',
	].join('\n');
	const schema = {
		type: 'object',
		required: ['body', 'citations'],
		properties: {
			body: {
				type: 'object',
				required: ['frameworkSummary', 'architectureShape', 'sharedContracts', 'storyBoundaries', 'nonFunctional', 'rolloutOverview', 'alternativesConsidered', 'chosenAlternative', 'openQuestions'],
				additionalProperties: false,
				properties: {
					summary: {
						type: 'object',
						required: ['prose'],
						additionalProperties: false,
						properties: {
							prose:    { type: 'string', minLength: 1 },
							audience: { enum: ['product', 'technical'] },
						},
					},
					frameworkSummary:  { type: 'string', minLength: 20 },
					architectureShape: { type: 'string', minLength: 20 },
					sharedContracts:   { type: 'array' },
					storyBoundaries:   { type: 'array', minItems: 1 },
					nonFunctional:     { type: 'object' },
					rolloutOverview:   { type: 'object' },
					alternativesConsidered: { type: 'array', minItems: 2 },
					chosenAlternative: { type: 'string', pattern: '^a\\d+$' },
					openQuestions:     { type: 'array', items: { type: 'string' } },
					erDefinition:      ER_DEFINITION_PROPERTY_SCHEMA,
					companions:        COMPANIONS_PROPERTY_SCHEMA,
					uxDefinition:      UX_DEFINITION_PROPERTY_SCHEMA,
					sequenceDefinition:            SEQUENCE_DEFINITION_PROPERTY_SCHEMA,
					componentDependencyDefinition: COMPONENT_DEFINITION_PROPERTY_SCHEMA,
					adherence:         ADHERENCE_PROPERTY_SCHEMA,
				},
			},
			citations: {
				type: 'array',
				minItems: 1,
				items: {
					type: 'object',
					required: ['id', 'kind', 'ref'],
					properties: {
						id:         { type: 'string', pattern: '^c\\d+$' },
						kind:       { enum: ['step-output', 'analyze-bundle', 'doc', 'code', 'stakeholder', 'convention', 'prior-artifact'] },
						ref:        { type: 'string', minLength: 1 },
						quotedText: { type: 'string' },
					},
					additionalProperties: false,
				},
			},
		},
		additionalProperties: false,
	} as const;
	return { systemPrompt, userTurn, schema: schema as unknown as Record<string, unknown> };
}

/**
 * S001 (harden-artifact-flows) — the pre-render companion-validation GATE. Runs
 * the four existing companion validators over whichever authored definitions the
 * body carries and, on ANY HIGH finding, returns a schema-kind RETRYABLE
 * `ValidationFailure` whose `details[]` carry the specific error messages — so the
 * finalizer surfaces it as a `FinalizeResult` failure and the client-driven
 * synthesize phase re-prompts the author, instead of the render helpers silently
 * swallowing the finding (k1). Returns `undefined` when every authored definition
 * is valid (or none is present) — the render helpers then run unchanged. It is
 * READ-ONLY: it never mutates the author's definition (k2). Only HIGH gates;
 * MED/LOW never block. The DiagramGenerationError infra-failure path is a separate
 * concern handled (swallowed) inside each render helper — an infra failure is NOT
 * an author error and must never reach this gate.
 */
export function firstCompanionValidationFailure(body: {
	readonly erDefinition?:                  ErDefinition | undefined;
	readonly uxDefinition?:                  UxDefinition | undefined;
	readonly sequenceDefinition?:            SequenceDefinition | undefined;
	readonly componentDependencyDefinition?: ComponentDependencyDefinition | undefined;
	readonly functionalDefinition?:          FunctionalDefinition | undefined;
}): ValidationResult | undefined {
	const failFor = (
		slot:     string,
		findings: readonly { readonly severity: string; readonly message: string }[],
	): ValidationResult | undefined => {
		const highs = findings.filter(f => f.severity === 'HIGH');
		if (highs.length === 0) return undefined;
		return {
			ok:        false,
			kind:      'schema',
			message:   `authored ${slot} companion failed validation (${highs.length} HIGH finding${highs.length === 1 ? '' : 's'}); it is not rendered until the definition conforms — fix it and re-submit`,
			details:   highs.map(f => `${slot}: ${f.message}`),
			retryable: true,
		};
	};
	if (body.erDefinition !== undefined) {
		const f = failFor('erDefinition', validateErDefinition(body.erDefinition, body.functionalDefinition));
		if (f !== undefined) return f;
	}
	if (body.uxDefinition !== undefined) {
		const f = failFor('uxDefinition', validateUxDefinition(body.uxDefinition, body.functionalDefinition));
		if (f !== undefined) return f;
	}
	if (body.sequenceDefinition !== undefined) {
		const f = failFor('sequenceDefinition', validateSequenceDefinition(body.sequenceDefinition));
		if (f !== undefined) return f;
	}
	if (body.componentDependencyDefinition !== undefined) {
		const f = failFor('componentDependencyDefinition', validateComponentDependencyDefinition(body.componentDependencyDefinition));
		if (f !== undefined) return f;
	}
	return undefined;
}

/**
 * sc4 (S003) — the AUTHOR-GATED companion render. The synthesizer LLM authors the
 * `erDefinition` into the body only when an ER materially aids understanding (the
 * content-gate); finalize renders the companion DETERMINISTICALLY — NO provider
 * here. The definition's validation is now the finalizer's pre-render gate
 * (`firstCompanionValidationFailure`), so this helper assumes an already-valid
 * definition and only renders the sibling `er-model.html` as a companion page
 * (render.ts → shell.ts), returning the CompanionArtifactRef the Diagrams slot
 * links. Never throws on a companion fault: a DiagramGenerationError (a missing
 * runtime or a failed write) leaves the erDefinition in-body without a picture
 * (that is NOT an author error). `destPath` is a sibling of the artifact `.md`.
 */
/** LLD-d9f85b3c S001/t8: the one header every companion of a finalize site
 *  shares. The companions are siblings of `mdPath`, so the source-doc link is the
 *  relative sibling filename (e.g. `./LLD.md`). Never throws. */
async function companionHeaderFor(repoPath: string, source: CompanionHeaderSource, artifactId: string, mdPath: string): Promise<CompanionHeader> {
	return resolveCompanionHeader({ repoPath, source, artifactId, sourceMdPath: mdPath }, companionHeaderDeps);
}

/** Test seam for the header's clock and user lookups. */
let companionHeaderDeps: CompanionHeaderDeps = {};
export function _setCompanionHeaderDepsForTests(deps?: CompanionHeaderDeps): void { companionHeaderDeps = deps ?? {}; }

async function renderErCompanionForBody(
	body:         { readonly erDefinition?: ErDefinition | undefined; readonly functionalDefinition?: FunctionalDefinition | undefined },
	destPath:     string,
	repoPath:     string,
	header:       CompanionHeader,
): Promise<CompanionArtifactRef | undefined> {
	const erDef = body.erDefinition;
	if (erDef === undefined) return undefined;
	// S001: validation is the finalizer's pre-render gate now
	// (firstCompanionValidationFailure) — this helper renders an already-valid
	// definition. A DiagramGenerationError (infra failure) is still swallowed below.
	try {
		return await renderErCompanion(erDef, 'ER model', destPath, { repoPath, header });
	} catch (err) {
		if (err instanceof DiagramGenerationError) {
			log.warn({ repoPath, status: err.status }, 'finalize: ER companion render failed; erDefinition stays in-body without a picture');
			return undefined;
		}
		throw err;
	}
}

/**
 * sc4 (S004) — the AUTHOR-GATED UX-mock companion render, the finalize peer of
 * renderErCompanionForBody. The synthesizer LLM authors the `uxDefinition` into the
 * body only when a user-facing experience materially aids understanding (the
 * content-gate); finalize renders the mock DETERMINISTICALLY — NO provider here.
 * Validation is the finalizer's pre-render gate (firstCompanionValidationFailure),
 * so this renders an already-valid uxDefinition as the sibling `ux-mock.html`
 * companion page (render.ts → shell.ts) and returns the kind:'ux-mock'
 * CompanionArtifactRef the S002 UX slot links (never inlined — ac1/k1). Never
 * throws on a companion fault: a DiagramGenerationError leaves the uxDefinition
 * in-body without a picture (k1/k3).
 */
async function renderUxCompanionForBody(
	body:         { readonly uxDefinition?: UxDefinition | undefined; readonly functionalDefinition?: FunctionalDefinition | undefined },
	destPath:     string,
	repoPath:     string,
	header:       CompanionHeader,
): Promise<CompanionArtifactRef | undefined> {
	const uxDef = body.uxDefinition;
	if (uxDef === undefined) return undefined;
	// S001: validation is the finalizer's pre-render gate now
	// (firstCompanionValidationFailure) — this helper renders an already-valid
	// definition. A DiagramGenerationError (infra failure) is still swallowed below.
	try {
		return await renderUxCompanion(uxDef, 'UX mock', destPath, { repoPath, header });
	} catch (err) {
		if (err instanceof DiagramGenerationError) {
			log.warn({ repoPath, status: err.status }, 'finalize: UX mock render failed; uxDefinition stays in-body without a picture');
			return undefined;
		}
		throw err;
	}
}

/**
 * sc3 (S003, artifact-companion-wiring) — the AUTHOR-GATED sequence + component
 * diagram companion render, the finalize peer of renderErCompanionForBody /
 * renderUxCompanionForBody. The synthesizer LLM authors a `sequenceDefinition`
 * and/or a `componentDependencyDefinition` into the body only when a behaviour /
 * structure diagram materially aids understanding (the content-gate); finalize
 * renders each DETERMINISTICALLY — NO provider here. Validation is the finalizer's
 * pre-render gate, so each authored definition renders as a sibling companion page
 * (render.ts → shell.ts) and returns its `kind:'diagram-mermaid'` ref.
 * Content-gated + non-throwing: an absent slot yields no companion, and a
 * DiagramGenerationError leaves that definition in-body without a picture (k1) —
 * a valid second definition still renders. Returns the
 * refs for whichever slots the body carries ([] when neither is present).
 */
async function renderDiagramCompanionsForBody(
	body:         { readonly sequenceDefinition?: SequenceDefinition | undefined; readonly componentDependencyDefinition?: ComponentDependencyDefinition | undefined },
	destDir:      string,
	repoPath:     string,
	header:       CompanionHeader,
): Promise<readonly CompanionArtifactRef[]> {
	const refs: CompanionArtifactRef[] = [];

	// S001: validation is the finalizer's pre-render gate now
	// (firstCompanionValidationFailure) — render each already-valid definition. A
	// per-definition DiagramGenerationError (infra failure) is still swallowed so a
	// valid sibling definition still renders.
	const seqDef = body.sequenceDefinition;
	if (seqDef !== undefined) {
		try {
			refs.push(await renderSequenceCompanion(seqDef, 'Sequence diagram', joinPath(destDir, 'sequence-diagram.html'), { repoPath, header }));
		} catch (err) {
			if (err instanceof DiagramGenerationError) {
				log.warn({ repoPath, status: err.status }, 'finalize: sequence companion render failed; sequenceDefinition stays in-body without a picture');
			} else {
				throw err;
			}
		}
	}

	const compDef = body.componentDependencyDefinition;
	if (compDef !== undefined) {
		try {
			refs.push(await renderComponentCompanion(compDef, 'Component dependencies', joinPath(destDir, 'component-dependency.html'), { repoPath, header }));
		} catch (err) {
			if (err instanceof DiagramGenerationError) {
				log.warn({ repoPath, status: err.status }, 'finalize: component companion render failed; componentDependencyDefinition stays in-body without a picture');
			} else {
				throw err;
			}
		}
	}

	return refs;
}

/** Merge a rendered companion ref into the body's `companions` (additive; never
 *  clobbers an existing entry). Returns the body unchanged when `ref` is absent. */
function withCompanion<T extends { readonly companions?: readonly CompanionArtifactRef[] | undefined }>(body: T, ref: CompanionArtifactRef | undefined): T {
	if (ref === undefined) return body;
	return { ...body, companions: [...(body.companions ?? []), ref] };
}

/** Merge several rendered companion refs into the body's `companions` (additive;
 *  folds each via withCompanion). Returns the body unchanged for an empty list. */
function withCompanions<T extends { readonly companions?: readonly CompanionArtifactRef[] | undefined }>(body: T, refs: readonly CompanionArtifactRef[]): T {
	return refs.reduce((b, ref) => withCompanion(b, ref), body);
}

async function finalizeDesignEpic(
	intent:      WorkflowIntent,
	stepOutputs: Readonly<Record<string, unknown>>,
	runId:       string,
	elapsedMs:   number,
	llmResponse: Record<string, unknown>,
	model:       string,
	attribution?: ArtifactModelAttribution,
): Promise<FinalizeResult> {
	if (typeof llmResponse !== 'object' || llmResponse === null) {
		return { ok: false, failure: schemaFailure(`synthesizer response is not an object`) };
	}
	const rawBody   = (llmResponse as { body?: unknown }).body;
	const citations = (llmResponse as { citations?: unknown }).citations;
	if (!isHldBody(rawBody)) {
		return { ok: false, failure: schemaFailure(
			`body does not match HldBody shape. Every field is REQUIRED, including nested arrays — ` +
			`each sharedContracts[] entry needs {id,name,purpose,interfaceSketch,ownedByStory,consumedByStories[],assumptions[]}; ` +
			`each storyBoundaries[] entry needs {storyId,owns[],depends[],internal}; ` +
			`each alternativesConsidered[] entry needs {id,name,oneLineSummary,approach,pros[],cons[],costEstimate}; ` +
			`rolloutOverview needs {phases[]:{name,includesStories[],rationale,backwardCompat,featureFlag},orderingRationale,riskyBits[]:{area,why,mitigation}}. ` +
			`Emit empty arrays [] where you have no items — never omit a field.`) };
	}
	// Derive `depends` deterministically from `consumedByStories` (the single
	// source of truth) BEFORE the graph check, so cg3 is satisfied by
	// construction and a bookkeeping drift never aborts the run. cg1/cg2 still
	// gate genuine cycles/inversions (they read consumedByStories, unchanged).
	const body = reconcileDependsFromConsumers(rawBody);
	if (!isHldCitationArray(citations)) {
		return { ok: false, failure: schemaFailure(`citations must be an array of { id, kind, ref }`) };
	}

	// s6 hard-fail scope-boundary items.
	const s6 = stepOutputs['s6'] as { results?: Array<{ itemId?: string; verdict?: string }> } | undefined;
	if (s6 !== undefined && Array.isArray(s6.results)) {
		const boundaryIds = new Set(['sbdry1', 'sbdry2', 'sbdry3', 'sbdry4']);
		const failed = s6.results.filter(r =>
			r.itemId !== undefined && boundaryIds.has(r.itemId) &&
			(r.verdict === 'missed' || r.verdict === 'ambiguous'),
		);
		if (failed.length > 0) {
			const items = failed.map(f => f.itemId).join(', ');
			return { ok: false, failure: boundaryHardFailure(`s6 scope-boundary hard-fail on: ${items}`) };
		}
	}

	// Cross-artifact invariants — HLD must fit the approved Epic.
	const epicHash = requireEpicHash(intent);
	const epic = requireApprovedEpic(intent.repoPath, epicHash);
	const epicStoryIds = epic.body.stories.map(s => s.id);
	const epicSlug = epic.meta.epicSlug ?? safeDeriveSlug(intent.focus);

	const coverIssues = checkStoryCoverage(body, epicStoryIds);
	if (coverIssues.length > 0) {
		return { ok: false, failure: { ok: false, kind: 'schema', message: 'HLD Story coverage broken', details: coverIssues } };
	}
	const ownIssues = checkOwnershipConsistency(body);
	if (ownIssues.length > 0) {
		return { ok: false, failure: { ok: false, kind: 'schema', message: 'HLD ownership inconsistent', details: ownIssues } };
	}
	const graphIssues = checkContractDependencyGraph(body, epic.body.stories);
	if (graphIssues.length > 0) {
		return { ok: false, failure: { ok: false, kind: 'schema', message: 'HLD contract dependency graph inconsistent (inverted/cyclic consumedByStories)', details: graphIssues } };
	}
	const rolloutIssues = checkRolloutCoverage(body, epicStoryIds);
	if (rolloutIssues.length > 0) {
		return { ok: false, failure: { ok: false, kind: 'schema', message: 'Rollout coverage broken', details: rolloutIssues } };
	}
	const sketchIssues = checkInterfaceSketchTypeLevel(body);
	if (sketchIssues.length > 0) {
		return { ok: false, failure: { ok: false, kind: 'schema', message: 'InterfaceSketch leaks implementation', details: sketchIssues } };
	}
	// chosenAlternative must actually appear in alternativesConsidered.
	const alt = body.alternativesConsidered.find(a => a.id === body.chosenAlternative);
	if (alt === undefined) {
		return { ok: false, failure: schemaFailure(`chosenAlternative '${body.chosenAlternative}' not in alternativesConsidered`) };
	}

	const nowISO = new Date().toISOString();
	const meta = {
		workflow:      'design.epic' as const,
		runId,
		repoPath:      intent.repoPath,
		createdAt:     nowISO,
		// Work-item folder anchor (sc2): keyed on the Epic's define createdAt so
		// the HLD lands in the same folder as its DEF.
		epicCreatedAt: requireEpicAnchor(intent.repoPath, epicHash),
		attribution:   attribution ?? singleModelAttribution(model),
		elapsedMs,
		repoIndexedAt: intent.repoIndexedAt,
		schemaVersion: HLD_SCHEMA_VERSION,
		epicHash,
		epicSlug,
	};
	// sc4 (S003): render + attach the ER companion when the LLM authored an
	// erDefinition (the author-gate). Deterministic + provider-free; a sibling of
	// the HLD.md, matching where synthesize writes it.
	const hldMd = hldArtifactPaths(intent.repoPath, epicHash, workItemAnchorCreatedAt(meta), 'epic', epicSlug).md;
	// S001: surface a HIGH companion-validation finding as a retryable FinalizeResult
	// failure (the author is re-prompted) instead of the render helpers swallowing
	// it. Runs before any render/write, so no partial artifact is produced.
	const companionValidationFailure = firstCompanionValidationFailure(body);
	if (companionValidationFailure !== undefined) return { ok: false, failure: companionValidationFailure };
	const companionHeader = await companionHeaderFor(intent.repoPath, {
		kind: 'HLD', epicHash, epicSlug, anchorCreatedAt: workItemAnchorCreatedAt(meta), summary: body.summary?.prose,
	}, hldArtifactId(epicHash), hldMd);
	const companionRef = await renderErCompanionForBody(body, joinPath(dirname(hldMd), 'er-model.html'), intent.repoPath, companionHeader);
	// sc4 (S004): a document can carry BOTH an ER diagram and a UX mock — render the
	// UX companion alongside the ER one and attach both refs.
	const uxCompanionRef = await renderUxCompanionForBody(body, joinPath(dirname(hldMd), 'ux-mock.html'), intent.repoPath, companionHeader);
	// sc3 (S003, artifact-companion-wiring): render + attach the sequence /
	// component-dependency companions when the LLM authored either (content-gated).
	const diagramRefs = await renderDiagramCompanionsForBody(body, dirname(hldMd), intent.repoPath, companionHeader);
	const authored: HldArtifact = {
		meta,
		body: withCompanions(withCompanion(withCompanion(body, companionRef), uxCompanionRef), diagramRefs),
		citations,
	};
	const renderedBody = renderHldMarkdown(authored);
	const check = validateBodyAndCitations(authored, renderedBody);
	if (!check.ok) return { ok: false, failure: check };
	const artifact = authored;
	// sc3 (S002): the renderer emits an in-body References section (no separate append).
	const renderedMd = renderedBody;
	const renderedJson = JSON.stringify(artifact, null, 2) + '\n';
	log.info(
		{ workflow: 'design.epic', runId, size: renderedMd.length, citations: citations.length, contracts: body.sharedContracts.length },
		'finalizeDesignEpic: artifact ready',
	);
	return {
		ok: true,
		finalized: {
			workflow:   'design.epic',
			renderedMd,
			renderedJson,
			artifact,
		},
	};
}

/** Epic-scoped workflows carry `params.epicHash` (16-char hex). */
function requireEpicHash(intent: WorkflowIntent): string {
	const hash = intent.params['epicHash'];
	assertEpicHash(hash, `${intent.workflow} requires intent.params.epicHash`);
	return hash;
}

/** Best-effort slug derivation for display. If the focus is too
 *  short / all-stopwords, fall back to the sliced focus so we always
 *  populate meta.epicSlug with something readable. A run started without
 *  a focus reaches finalize with `intent.focus === undefined`; guard it
 *  up front so neither `deriveSlug` nor the `.slice` fallback ever
 *  dereferences undefined (which would throw and abort the whole run). */
export function safeDeriveSlug(focus: string | undefined): string {
	if (focus === undefined || focus.length === 0) return 'untitled';
	try { return deriveSlug(focus); }
	catch { return focus.slice(0, 40).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'untitled'; }
}

/**
 * ISSUE-c00559b7 — the label a work item's HEAD artifact (SPEC, DEF, ISSUE, or a
 * standalone LLD with no head above it) is named by: derived from a short
 * written title when there is one, so the folder names the subject rather than
 * the first words of the stage's prompt. A title that is absent, empty, or too
 * short to make a slug (all stopwords, say) falls back to the focus, as before.
 * No extra LLM call: the synthesizer writes the title in the same pass.
 */
export function headLabel(title: string | undefined, focus: string | undefined): string {
	if (title !== undefined && title.trim().length > 0) {
		try { return deriveSlug(title); } catch { /* degenerate title: use the focus */ }
	}
	return safeDeriveSlug(focus);
}

// ---------------------------------------------------------------------------
// design.story (LLD) workflow
// ---------------------------------------------------------------------------

function designStoryDecomposer(intent: WorkflowIntent): DecomposerPrompt {
	const epicHash = requireEpicHash(intent);
	const storyId  = requireStoryId(intent);
	const systemPrompt = [
		'You are the workflow decomposer for the `design.story` (LLD) workflow.',
		'',
		'The LLD workflow always runs the SAME eight steps in the SAME order (s7 short-circuits for new-capability Epics):',
		'  s1: `context.assemble`       — analyze bundles at Story scope',
		'  s2: `alternatives.enumerate` — 2-4 contract/data-model shapes',
		'  s3: `alternatives.judge`     — score against Story + HLD constraints',
		'  s4: `contract.detail`        — Story API + data model + shared-contract interaction',
		'  s5: `error.paths`            — errors, edges, invariants to preserve',
		'  s6: `test.strategy`          — test types + acceptance mapping',
		'  s7: `migration.write`        — conditional; runs only for enhancement flavor',
		'  s8: `checklist.verify`       — LLD audit',
		'',
		'Params are `{}` on every step. Runners read prior step outputs via the executor.',
	].join('\n');
	const userTurn = `Focus: ${intent.focus}\nEpic hash: ${epicHash}   Story: ${storyId}\nEmit the plan JSON now.`;
	const schema = {
		type: 'object',
		required: ['workflow', 'steps'],
		properties: {
			workflow:  { const: 'design.story' },
			rationale: { type: 'string' },
			steps: {
				type:     'array',
				minItems: 8,
				maxItems: 8,
				items: {
					type: 'object',
					required: ['id', 'runner', 'params'],
					properties: {
						id:     { type: 'string', pattern: '^s[1-8]$' },
						runner: { enum: ['context.assemble', 'alternatives.enumerate', 'alternatives.judge', 'contract.detail', 'error.paths', 'test.strategy', 'migration.write', 'checklist.verify'] },
						params: { type: 'object' },
						note:   { type: 'string' },
					},
					additionalProperties: false,
				},
			},
		},
		additionalProperties: false,
	} as const;
	return { systemPrompt, userTurn, schema: schema as unknown as Record<string, unknown> };
}

function designStorySynthesizer(
	intent:      WorkflowIntent,
	stepOutputs: Readonly<Record<string, unknown>>,
): SynthesizerPrompt {
	const epicHash = requireEpicHash(intent);
	const storyId  = requireStoryId(intent);
	// Standalone (triage-routed) runs have no parent HLD — synthesize the same
	// single-story context the step runners use (one shared definition, so the
	// synthesizer never demands an HLD the run doesn't have).
	const hldSlice = isStandaloneParams(intent.params)
		? standaloneStoryContext(intent.params, intent.focus).hldSlice
		: extractHldContextSlice(requireApprovedHld(intent.repoPath, epicHash), storyId);
	const s7 = stepOutputs['s7'] as { skipped?: boolean } | undefined;
	const migrationOptional = s7 !== undefined && s7.skipped === true;

	const systemPrompt = [
		'You are the synthesizer for the `design.story` (LLD) workflow.',
		'',
		'Read s1..s8 outputs and emit an LldArtifact JSON matching the schema.',
		'',
		'HARD RULES:',
		'- `body.hldContextSlice` MUST be verbatim from the HLD context slice below.',
		'- `body.contractDetails`, `body.dataModelChanges`, `body.interactionWithShared` MUST be verbatim from s4, except that every `callSites` entry is written in the form the file-reference rule below requires.',
		'- `body.summary` MUST be carried verbatim from s4.summary when s4 emitted one; `body.contextRefs` MUST be carried verbatim from s4.contextRefs when s4 emitted them. Omit either when s4 has none — the renderer derives the HLD-context reference from the Epic hash by default (do NOT invent contextRefs).',
		'- `body.errorPaths` MUST be verbatim from s5.',
		'- `body.testStrategy` MUST be verbatim from s6.',
		`- ${migrationOptional
			? '`body.migration` MUST be OMITTED (Epic is new-capability; s7 short-circuited).'
			: '`body.migration` MUST be verbatim from s7.'}`,
		'- `body.alternativesConsidered` MUST list every alternative from s2 by `id`, with losers carrying `reasonRejected` pulled from s3. The daemon fills every other field from s2, so they need not be repeated.',
		'- `body.chosenAlternative` MUST equal s3.winnerId.',
		'- `body.epicImpact` MUST be carried verbatim from s1.epicImpact when s1 emitted one (the Epic impact analysis of a Story whose Epic already has built Stories). Omit it when s1 has none.',
		'- `body.openQuestions` collects `missed`/`ambiguous` verdicts from s8 (except sbdry1-5 which hard-fail).',
		ER_CONTENT_GATE_RULE,
		UX_CONTENT_GATE_RULE,
		SEQUENCE_CONTENT_GATE_RULE,
		COMPONENT_CONTENT_GATE_RULE,
		'- Citation ids `cN` reference `citations[]`; every claim in body cites at least one.',
		PATH_FORM_RULE,
	].join('\n');
	const userTurn = [
		`Focus: ${intent.focus}   Epic: ${epicHash}   Story: ${storyId}`,
		'',
		'HLD context slice (verbatim into body.hldContextSlice):',
		'```json',
		JSON.stringify(hldSlice, null, 2),
		'```',
		'',
		'Step outputs:',
		'```json',
		JSON.stringify(stepOutputs, null, 2),
		'```',
		'',
		'Emit the LldArtifact JSON now.',
	].join('\n');

	const schema = {
		type: 'object',
		required: ['body', 'citations'],
		properties: {
			body: {
				type: 'object',
				required: ['hldContextSlice', 'contractDetails', 'dataModelChanges', 'interactionWithShared', 'errorPaths', 'testStrategy', 'alternativesConsidered', 'chosenAlternative', 'openQuestions'],
				additionalProperties: false,
				properties: {
					summary: {
						type: 'object',
						required: ['prose'],
						additionalProperties: false,
						properties: {
							prose:    { type: 'string', minLength: 1 },
							audience: { enum: ['product', 'technical'] },
						},
					},
					contextRefs: {
						type: 'array',
						items: {
							type: 'object',
							required: ['sourceArtifactId', 'sectionId'],
							additionalProperties: false,
							properties: {
								sourceArtifactId: { type: 'string', minLength: 1 },
								sectionId:        { type: 'string', minLength: 1 },
							},
						},
					},
					hldContextSlice:       { type: 'object' },
					contractDetails:       { type: 'object' },
					dataModelChanges:      { type: 'array' },
					interactionWithShared: { type: 'array' },
					errorPaths:            { type: 'object' },
					testStrategy:          { type: 'object' },
					migration:             { type: 'object' },
					alternativesConsidered: { type: 'array', minItems: 2, items: { type: 'object', required: ['id'], properties: { id: { type: 'string' }, reasonRejected: { type: 'string' } } } },
					chosenAlternative:     { type: 'string', pattern: '^a\\d+$' },
					openQuestions:         { type: 'array', items: { type: 'string' } },
					epicImpact:            epicImpactSchema,
					erDefinition:          ER_DEFINITION_PROPERTY_SCHEMA,
					companions:            COMPANIONS_PROPERTY_SCHEMA,
					uxDefinition:          UX_DEFINITION_PROPERTY_SCHEMA,
					sequenceDefinition:            SEQUENCE_DEFINITION_PROPERTY_SCHEMA,
					componentDependencyDefinition: COMPONENT_DEFINITION_PROPERTY_SCHEMA,
					adherence:             ADHERENCE_PROPERTY_SCHEMA,
				},
			},
			citations: {
				type: 'array',
				minItems: 1,
				items: {
					type: 'object',
					required: ['id', 'kind', 'ref'],
					properties: {
						id:         { type: 'string', pattern: '^c\\d+$' },
						kind:       { enum: ['step-output', 'analyze-bundle', 'doc', 'code', 'stakeholder', 'convention', 'prior-artifact'] },
						ref:        { type: 'string', minLength: 1 },
						quotedText: { type: 'string' },
					},
					additionalProperties: false,
				},
			},
		},
		additionalProperties: false,
	} as const;
	return { systemPrompt, userTurn, schema: schema as unknown as Record<string, unknown> };
}

/**
 * ISSUE-36cbeeac485c0af7: an LLD's alternatives as the alternatives step (s2) wrote them, so what
 * the synthesizing model re-types cannot lose or change them. The author contributes only which
 * ids are listed and each `reasonRejected`. A defect in s2 itself is not retryable: every
 * resubmission would meet the same stored step output. A run with no s2 output has nothing to
 * overlay, so the submitted list must be complete as it stands.
 */
function applyStepAlternatives(
	submitted:   readonly Alternative[],
	stepOutputs: Readonly<Record<string, unknown>>,
): { ok: true; value: readonly Alternative[] } | { ok: false; failure: ValidationResult } {
	const fields = 'id, name, oneLineSummary, approach, pros, cons and costEstimate';
	const step = stepOutputs['s2'] as { alternatives?: unknown } | null | undefined;
	if (step === undefined) {
		const incomplete = submitted.filter(a => !isAlternative(a)).map(a => (a as { id?: unknown } | null)?.id ?? '(no id)');
		if (incomplete.length === 0) return { ok: true, value: submitted };
		return { ok: false, failure: schemaFailure(`alternativesConsidered entries ${incomplete.join(', ')} are incomplete: each needs ${fields}`) };
	}

	const source = step?.alternatives;
	const restart = 'Restart design.story: resubmitting cannot correct the alternatives step.';
	if (!Array.isArray(source) || !source.every(isAlternative)) {
		return { ok: false, failure: { ok: false, kind: 'schema', retryable: false, message: `the alternatives step output is malformed: each alternative needs ${fields}. ${restart}` } };
	}
	const records = source as readonly Alternative[];
	const recordIds = records.map(r => r.id);
	if (new Set(recordIds).size !== recordIds.length) {
		return { ok: false, failure: { ok: false, kind: 'schema', retryable: false, message: `the alternatives step output has duplicate ids (${recordIds.join(', ')}). ${restart}` } };
	}

	const ids = submitted.map(a => (a as { id?: unknown } | null)?.id);
	const duplicates = ids.filter((id, i) => ids.indexOf(id) !== i);
	const unknownIds = ids.filter(id => typeof id !== 'string' || !recordIds.includes(id));
	const missing = recordIds.filter(id => !ids.includes(id));
	if (duplicates.length > 0 || unknownIds.length > 0 || missing.length > 0) {
		const parts = [
			duplicates.length > 0 ? `duplicated: ${duplicates.join(', ')}` : '',
			unknownIds.length > 0 ? `not in the alternatives step: ${unknownIds.join(', ')}` : '',
			missing.length > 0 ? `missing: ${missing.join(', ')}` : '',
		].filter(p => p.length > 0);
		return { ok: false, failure: schemaFailure(`alternativesConsidered must list each alternative step id exactly once (${parts.join('; ')})`) };
	}

	return {
		ok: true,
		value: submitted.map(a => {
			const r = records.find(x => x.id === a.id)!;
			const base: Alternative = { id: r.id, name: r.name, oneLineSummary: r.oneLineSummary, approach: r.approach, pros: r.pros, cons: r.cons, costEstimate: r.costEstimate };
			return typeof a.reasonRejected === 'string' ? { ...base, reasonRejected: a.reasonRejected } : base;
		}),
	};
}

async function finalizeDesignStory(
	intent:      WorkflowIntent,
	stepOutputs: Readonly<Record<string, unknown>>,
	runId:       string,
	elapsedMs:   number,
	llmResponse: Record<string, unknown>,
	model:       string,
	attribution?: ArtifactModelAttribution,
): Promise<FinalizeResult> {
	if (typeof llmResponse !== 'object' || llmResponse === null) {
		return { ok: false, failure: schemaFailure(`synthesizer response is not an object`) };
	}
	const rawBody   = (llmResponse as { body?: unknown }).body;
	const citations = (llmResponse as { citations?: unknown }).citations;
	if (!isLldBody(rawBody)) {
		return { ok: false, failure: schemaFailure(`body does not match LldBody shape`) };
	}
	if (!isLldCitationArray(citations)) {
		return { ok: false, failure: schemaFailure(`citations must be an array of { id, kind, ref }`) };
	}

	// s8 hard-fail scope-boundary items. sbdry5 = adjacent-scope over-reach
	// (designing/implementing a sibling story's owned scope) — the LLM-judged
	// half of the scope-awareness guard; the deterministic half runs below on
	// the epic-parented path (findAdjacentScopeViolations).
	const s8 = stepOutputs['s8'] as { results?: Array<{ itemId?: string; verdict?: string; evidence?: string; notes?: string }> } | undefined;
	if (s8 !== undefined && Array.isArray(s8.results)) {
		const boundaryIds = new Set(['sbdry1', 'sbdry2', 'sbdry3', 'sbdry4', 'sbdry5']);
		const failed = s8.results.filter(r =>
			r.itemId !== undefined && boundaryIds.has(r.itemId) &&
			(r.verdict === 'missed' || r.verdict === 'ambiguous'),
		);
		if (failed.length > 0) {
			const items = failed.map(f => f.itemId).join(', ');
			return { ok: false, failure: boundaryHardFailure(`s8 scope-boundary hard-fail on: ${items}`, boundaryFindings(failed)) };
		}
	}

	// ISSUE-36cbeeac485c0af7: an LLD's citations meet the file-reference rule whatever kind they carry.
	const citationRefs = checkNonPathCitationRefs(citations, intent.repoPath);
	if (!citationRefs.ok) return { ok: false, failure: citationRefs };

	// ISSUE-36cbeeac485c0af7: both paths store the alternatives step's content, not the author's copy.
	const alternatives = applyStepAlternatives(rawBody.alternativesConsidered, stepOutputs);
	if (!alternatives.ok) return { ok: false, failure: alternatives.failure };
	// ISSUE-1b3caadf04023d33: a later Story of an Epic carries the Epic impact analysis from the first step, verbatim.
	const epicImpact = resolveEpicImpact(intent.repoPath, intent.params['epicHash'], intent.params['storyId'], stepOutputs, rawBody.epicImpact);
	if (!epicImpact.ok) return { ok: false, failure: schemaFailure(`Epic impact analysis: ${epicImpact.reason}`) };
	const { epicImpact: _authoredImpact, ...rawBodyRest } = rawBody;
	const body: LldBody = { ...rawBodyRest, alternativesConsidered: alternatives.value, ...(epicImpact.epicImpact !== undefined ? { epicImpact: epicImpact.epicImpact } : {}) };

	// Standalone LLD (triage-routed non-Epic feature) — no parent Epic/HLD to
	// validate against. Skip the HLD cross-artifact checks + amendment back-flow
	// and stamp the triage provenance instead. See `docs/plans/feature-triage-router.md`.
	if (intent.params['standalone'] === true) {
		return await finalizeStandaloneLld(intent, runId, elapsedMs, body, citations, model, attribution);
	}

	// Cross-artifact invariants — LLD must fit approved Epic + HLD.
	const epicHash = requireEpicHash(intent);
	const storyId  = requireStoryId(intent);
	const epic     = requireApprovedEpic(intent.repoPath, epicHash);
	const hld      = requireApprovedHld(intent.repoPath, epicHash);
	const epicSlug = epic.meta.epicSlug ?? safeDeriveSlug(intent.focus);
	const story    = epic.body.stories.find(s => s.id === storyId);
	if (story === undefined) {
		return { ok: false, failure: schemaFailure(`Story '${storyId}' not found in Epic '${epicHash}'`) };
	}

	// Deterministic adjacent-scope ownership guard (sbdry5's certain half):
	// refuse an LLD that `implements` a shared contract the HLD assigns to a
	// sibling story. Routes through the same non-retryable boundary hard-fail as
	// the s8 sbdry checklist items. No-op when the story has no siblings.
	const adjacentViolations = findAdjacentScopeViolations(body, extractHldContextSlice(hld, storyId));
	if (adjacentViolations.length > 0) {
		const items = adjacentViolations.map(f => f.detail).join('; ');
		return { ok: false, failure: boundaryHardFailure(`s8 adjacent-scope hard-fail: ${items}`, adjacentViolations) };
	}

	// Migration conditional consistency.
	const s7 = stepOutputs['s7'] as { skipped?: boolean } | undefined;
	const migrationExpected = epic.body.flavor === 'enhancement';
	if (migrationExpected && body.migration === undefined) {
		return { ok: false, failure: schemaFailure(`Epic flavor is enhancement but body.migration is missing`) };
	}
	if (!migrationExpected && body.migration !== undefined) {
		return { ok: false, failure: schemaFailure(`Epic flavor is new-capability but body.migration is present (s7 should have been skipped: ${JSON.stringify(s7)})`) };
	}

	const scRefIssues       = checkSharedContractRefs(body, hld);
	const implIssues        = checkImplementOwnership(body, hld, storyId);
	const acIssues          = checkAcceptanceMapping(body, story.acceptanceCriteria.map(ac => ac.id));
	const apiSigIssues      = checkApiSignaturesTypeLevel(body);
	const combined = [...scRefIssues, ...implIssues, ...acIssues, ...apiSigIssues];
	if (combined.length > 0) {
		return { ok: false, failure: { ok: false, kind: 'schema', message: 'LLD cross-artifact checks failed', details: combined } };
	}

	// chosenAlternative sanity
	if (!body.alternativesConsidered.some(a => a.id === body.chosenAlternative)) {
		return { ok: false, failure: schemaFailure(`chosenAlternative '${body.chosenAlternative}' not in alternativesConsidered`) };
	}

	// LLD anchors to (a) the BASE HLD runId (not amendment applier's
	// output) and (b) the ids of every approved amendment currently
	// applied. Read base separately so we can capture the true
	// runId — `requireApprovedHld` returns the effective view where
	// meta.runId still equals base.runId, but read the disk copy to
	// be sure.
	const baseHld = readBaseHld(intent.repoPath, epicHash);
	const appliedAmendments = listApprovedAmendments(intent.repoPath, epicHash);
	const effectiveHash = getEffectiveHash(intent.repoPath, epicHash, baseHld);

	const nowISO = new Date().toISOString();
	const meta = {
		workflow:      'design.story' as const,
		runId,
		repoPath:      intent.repoPath,
		createdAt:     nowISO,
		attribution:   attribution ?? singleModelAttribution(model),
		elapsedMs,
		repoIndexedAt: intent.repoIndexedAt,
		schemaVersion: LLD_SCHEMA_VERSION,
		// Work-item folder anchor (sc2): an Epic Story's LLD is keyed on the
		// Epic's define createdAt so it lands in the Story's folder.
		epicCreatedAt:        requireEpicAnchor(intent.repoPath, epicHash),
		epicHash,
		epicSlug,
		storyId,
		hldBaseRunId:         baseHld.meta.runId,
		hldEffectiveHash:     effectiveHash,
		hldAmendmentsApplied: appliedAmendments.map(a => a.id),
		storyTitle:           story.title,
	};
	// sc4 (S003): render + attach the ER companion when the LLM authored an
	// erDefinition (author-gate). Deterministic; a sibling of the LLD.md.
	const lldMd = lldArtifactPaths(intent.repoPath, epicHash, storyId, workItemAnchorCreatedAt(meta), 'epic', epicSlug).md;
	// S001: surface a HIGH companion-validation finding as a retryable FinalizeResult
	// failure (the author is re-prompted) instead of the render helpers swallowing
	// it. Runs before any render/write, so no partial artifact is produced.
	const companionValidationFailure = firstCompanionValidationFailure(body);
	if (companionValidationFailure !== undefined) return { ok: false, failure: companionValidationFailure };
	const companionHeader = await companionHeaderFor(intent.repoPath, {
		kind: 'LLD-epic', epicHash, epicSlug, storyId, anchorCreatedAt: workItemAnchorCreatedAt(meta),
		storyTitle: story.title, userValue: story.userValue,
	}, lldArtifactId(epicHash, storyId), lldMd);
	const companionRef = await renderErCompanionForBody(body, joinPath(dirname(lldMd), 'er-model.html'), intent.repoPath, companionHeader);
	// sc4 (S004): render the UX mock companion alongside the ER one; both refs attach.
	const uxCompanionRef = await renderUxCompanionForBody(body, joinPath(dirname(lldMd), 'ux-mock.html'), intent.repoPath, companionHeader);
	// sc3 (S003, artifact-companion-wiring): render + attach the sequence /
	// component-dependency companions when the LLM authored either (content-gated).
	const diagramRefs = await renderDiagramCompanionsForBody(body, dirname(lldMd), intent.repoPath, companionHeader);
	const authored: LldArtifact = {
		meta,
		body: withCompanions(withCompanion(withCompanion(body, companionRef), uxCompanionRef), diagramRefs),
		citations,
	};
	const renderedBody = renderLldMarkdown(authored);
	const check = validateBodyAndCitations({ meta: authored.meta, body: authored.body as LldBody, citations: authored.citations }, renderedBody);
	if (!check.ok) return { ok: false, failure: check };
	const artifact = authored;
	// sc3 (S002): the renderer emits an in-body References section (no separate append).
	const renderedMd = renderedBody;
	const renderedJson = JSON.stringify(artifact, null, 2) + '\n';

	// Collect any amendment proposals from s4 / s5 outputs + persist
	// them as pending AmendmentRecords. Dry-runs the applier against
	// the CURRENT effective HLD to catch obviously-broken proposals
	// before writing to disk — a proposal that even the applier
	// refuses would never be approvable, so refusing at finalize is
	// the right time.
	const proposals = collectAmendmentProposals(stepOutputs);
	const persisted: string[] = [];
	if (proposals.length > 0) {
		const currentEffective = applyAmendments(baseHld.body, appliedAmendments);
		for (const p of proposals) {
			try {
				applyAmendments(currentEffective, [
					{
						id: 'dry-run', epicHash, epicSlug, hldBaseRunId: baseHld.meta.runId,
						amendment: p.amendment, rationale: p.rationale, citations: p.citations,
						proposedBy: { workflow: 'design.story', runId, storyId, stepId: p.stepId },
						proposedAt: new Date().toISOString(), status: 'approved',
					},
				]);
			} catch (err) {
				const msg = err instanceof AmendmentApplyError ? err.message : (err instanceof Error ? err.message : String(err));
				// An amendment proposal is OPTIONAL back-flow — a small HLD tweak
				// the LLD noticed. A malformed proposal (breaking flag missing,
				// unknown contract, applier null-deref, …) must NOT fail the
				// otherwise-valid LLD: drop it with a warning and continue. The
				// LLD proceeds against the current effective HLD; a genuinely
				// needed HLD change resurfaces as a real back-flow, not a synth
				// failure that burns the whole (expensive) LLD generation.
				log.warn({ runId, storyId, stepId: p.stepId, amendmentType: (p.amendment as { type?: string }).type, err: msg }, 'design.story: dropping invalid amendment proposal; LLD proceeds without it');
				continue;
			}
			const amendmentId = nextAmendmentId(intent.repoPath, epicHash);
			const record: AmendmentRecord = {
				id:           amendmentId,
				epicHash,
				epicSlug,
				hldBaseRunId: baseHld.meta.runId,
				amendment:    p.amendment,
				rationale:    p.rationale,
				citations:    p.citations,
				proposedBy:   { workflow: 'design.story', runId, storyId, stepId: p.stepId },
				proposedAt:   new Date().toISOString(),
				status:       'pending',
			};
			await proposeAmendment(intent.repoPath, record);
			persisted.push(amendmentId);
		}
	}

	log.info(
		{ workflow: 'design.story', runId, epicHash, storyId, size: renderedMd.length, citations: citations.length, amendmentProposals: persisted.length },
		'finalizeDesignStory: artifact ready',
	);
	return {
		ok: true,
		finalized: {
			workflow:   'design.story',
			renderedMd,
			renderedJson,
			artifact,
		},
	};
}

/** Finalize a STANDALONE LLD — a triage-routed non-Epic feature. No parent
 *  Epic/HLD, so the HLD cross-artifact checks + amendment back-flow are skipped;
 *  the `hld*` meta fields carry self-consistent sentinels (inert — the
 *  `requireApprovedLld` gate skips staleness for a standalone LLD), and the
 *  triage provenance (`standalone` / `sizeClass` / `triageRationale`) is
 *  stamped. See `docs/plans/feature-triage-router.md`. */
async function finalizeStandaloneLld(
	intent:    WorkflowIntent,
	runId:     string,
	elapsedMs: number,
	body:      LldBody,
	citations: readonly import('./types.js').Citation[],
	model:     string,
	attribution?: ArtifactModelAttribution,
): Promise<FinalizeResult> {
	const epicHash = requireEpicHash(intent);   // self-minted by augmentStandaloneParams
	const storyId  = requireStoryId(intent);
	// S001/t3 — INHERIT the work item's label from its definition artifact (DEF or
	// ISSUE alike) rather than coining a new one from this stage's own focus prose.
	// Same inherit-then-fallback shape the three sibling finalizers already use;
	// this was the one site that re-derived for a work item that ALREADY had a
	// label, which is how an ISSUE and its own LLD ended up with different labels
	// and therefore different folders. safeDeriveSlug stays the fallback for a work
	// item with no definition artifact to inherit from, and an empty-string label
	// counts as absent so it can never compose a folder name starting with '-'.
	//
	// ISSUE-c00559b7 — with no head yet (a first-time standalone feature, whose LLD
	// IS the head), the label comes from the Story title triage passed, not the
	// focus prose. A re-finalized LLD inherits the label its own earlier version
	// carries, since that LLD now heads the work item.
	const storyTitle = typeof intent.params['storyTitle'] === 'string' ? intent.params['storyTitle'] as string : undefined;
	const epicSlug = inheritedEpicSlug(intent.repoPath, epicHash, headLabel(storyTitle, intent.focus));

	// A standalone LLD has no parent Epic, so there is no EXTERNAL acceptance
	// contract to validate the test-strategy mapping against — the LLD is
	// authoritative for its own acceptance surface. Running checkAcceptanceMapping
	// with an empty Epic criteria set spuriously rejects every mapping the
	// test-strategy step legitimately produced (the dogfood retry). Keep the
	// HLD-independent API-signature check.
	const apiSigIssues = checkApiSignaturesTypeLevel(body);
	if (apiSigIssues.length > 0) {
		return { ok: false, failure: { ok: false, kind: 'schema', message: 'standalone LLD checks failed', details: apiSigIssues } };
	}
	if (!body.alternativesConsidered.some(a => a.id === body.chosenAlternative)) {
		return { ok: false, failure: schemaFailure(`chosenAlternative '${body.chosenAlternative}' not in alternativesConsidered`) };
	}

	const sizeClass = readSizeClassParam(intent);
	const triageRationale = typeof intent.params['triageRationale'] === 'string'
		? (intent.params['triageRationale'] as string) : undefined;
	// Provenance (S009/ac3-parity with s8): when this standalone LLD was seeded
	// from an approved spec, the start params carry its specHash — stamp it so
	// the LLD identifies its source. Absent on a plain-focus run (ac4).
	const seededFromSpec = typeof intent.params['specHash'] === 'string' && intent.params['specHash'].length > 0
		? intent.params['specHash'] as string
		: undefined;

	// The work item's folder ANCHOR, inherited from its definition artifact like
	// the label above. Without it the anchor falls back to this LLD's own
	// createdAt, so an LLD written on a later day than its ISSUE composed a second
	// folder (ISSUE-0b2faed8) — and the BUILD / code-review records, which follow
	// the LLD, went with it. Omitted, not defaulted, when there is no definition
	// artifact: a standalone LLD that IS the work item's first record keeps
	// anchoring on its own createdAt, exactly as before.
	const lldCreatedAt = new Date().toISOString();
	const epicCreatedAt = stampRootAnchor(intent.repoPath, epicHash, lldCreatedAt);

	const meta = {
		workflow:      'design.story' as const,
		runId,
		repoPath:      intent.repoPath,
		createdAt:     lldCreatedAt,
		epicCreatedAt,
		attribution:   attribution ?? singleModelAttribution(model),
		elapsedMs,
		repoIndexedAt: intent.repoIndexedAt,
		schemaVersion: LLD_SCHEMA_VERSION,
		epicHash,
		epicSlug,
		storyId,
		// Self-consistent sentinels — no parent HLD. Inert: the LLD gate
		// skips staleness for a standalone LLD.
		hldBaseRunId:         runId,
		hldEffectiveHash:     computeHldEffectiveHash(runId, []),
		hldAmendmentsApplied: [],
		storyTitle:           storyTitle ?? body.hldContextSlice.boundary.internal,
		standalone:           true,
		...(sizeClass !== undefined ? { sizeClass } : {}),
		...(triageRationale !== undefined ? { triageRationale } : {}),
		...(seededFromSpec !== undefined ? { seededFromSpec } : {}),
	};
	// sc4 (S003): render + attach the ER companion when the LLM authored an
	// erDefinition (author-gate). Deterministic; a sibling of the standalone LLD.md.
	const lldMd = lldArtifactPaths(intent.repoPath, epicHash, storyId, workItemAnchorCreatedAt(meta), workItemKindOf(meta), epicSlug).md;
	// S001: surface a HIGH companion-validation finding as a retryable FinalizeResult
	// failure (the author is re-prompted) instead of the render helpers swallowing
	// it. Runs before any render/write, so no partial artifact is produced.
	const companionValidationFailure = firstCompanionValidationFailure(body);
	if (companionValidationFailure !== undefined) return { ok: false, failure: companionValidationFailure };
	const companionHeader = await companionHeaderFor(intent.repoPath, {
		kind: 'LLD-standalone', epicHash, storyId, anchorCreatedAt: workItemAnchorCreatedAt(meta),
		storyTitle: storyTitle ?? body.hldContextSlice.boundary.internal, summary: body.summary?.prose,
	}, lldArtifactId(epicHash, storyId), lldMd);
	const companionRef = await renderErCompanionForBody(body, joinPath(dirname(lldMd), 'er-model.html'), intent.repoPath, companionHeader);
	// sc4 (S004): render the UX mock companion alongside the ER one; both refs attach.
	const uxCompanionRef = await renderUxCompanionForBody(body, joinPath(dirname(lldMd), 'ux-mock.html'), intent.repoPath, companionHeader);
	// sc3 (S003, artifact-companion-wiring): render + attach the sequence /
	// component-dependency companions when the LLM authored either (content-gated).
	const diagramRefs = await renderDiagramCompanionsForBody(body, dirname(lldMd), intent.repoPath, companionHeader);
	const authored: LldArtifact = {
		meta,
		body: withCompanions(withCompanion(withCompanion(body, companionRef), uxCompanionRef), diagramRefs),
		citations,
	};
	const renderedBody = renderLldMarkdown(authored);
	const check = validateBodyAndCitations(
		{ meta: authored.meta, body: authored.body as LldBody, citations: authored.citations },
		renderedBody,
	);
	if (!check.ok) return { ok: false, failure: check };
	const artifact = authored;
	// sc3 (S002): the renderer emits an in-body References section (no separate append).
	const renderedMd = renderedBody;
	const renderedJson = JSON.stringify(artifact, null, 2) + '\n';

	log.info(
		{ workflow: 'design.story', runId, epicHash, storyId, standalone: true, sizeClass, size: renderedMd.length, citations: citations.length },
		'finalizeStandaloneLld: artifact ready',
	);
	return { ok: true, finalized: { workflow: 'design.story', renderedMd, renderedJson, artifact } };
}

function readSizeClassParam(intent: WorkflowIntent): SizeClass | undefined {
	const v = intent.params['sizeClass'];
	return typeof v === 'string' && (SIZE_CLASSES as readonly string[]).includes(v)
		? (v as SizeClass) : undefined;
}

// Collect any amendment proposals from an LLD step-output map.
// Returns an empty array when no step emitted a proposal.
interface ProposalCarrier {
	readonly stepId:    string;
	readonly amendment: Amendment;
	readonly rationale: string;
	readonly citations: readonly import('./types.js').Citation[];
}

function collectAmendmentProposals(stepOutputs: Readonly<Record<string, unknown>>): readonly ProposalCarrier[] {
	const out: ProposalCarrier[] = [];
	for (const stepId of ['s4', 's5']) {
		const step = stepOutputs[stepId] as { hld?: { amendmentProposal?: unknown } } | undefined;
		if (step === undefined || typeof step !== 'object' || step.hld === undefined) continue;
		const proposal = step.hld.amendmentProposal;
		if (proposal === undefined || proposal === null || typeof proposal !== 'object') continue;
		const p = proposal as { amendment?: unknown; rationale?: unknown; citations?: unknown };
		if (!isAmendment(p.amendment) || typeof p.rationale !== 'string') continue;
		const citations = Array.isArray(p.citations) ? (p.citations as import('./types.js').Citation[]) : [];
		out.push({ stepId, amendment: p.amendment, rationale: p.rationale, citations });
	}
	return out;
}

function requireStoryId(intent: WorkflowIntent): string {
	const id = intent.params['storyId'];
	if (typeof id !== 'string' || id.length === 0) {
		throw new Error(`design.story requires intent.params.storyId`);
	}
	return id;
}

// ---------------------------------------------------------------------------
// plan workflow (Story LLD -> N Tasks)
// ---------------------------------------------------------------------------

function planDecomposer(intent: WorkflowIntent): DecomposerPrompt {
	const epicHash = requireEpicHash(intent);
	const storyId  = requireStoryId(intent);
	const systemPrompt = [
		'You are the workflow decomposer for the `plan` workflow.',
		'',
		'The `plan` workflow always runs the SAME six steps in the SAME order:',
		'  s1: `context.assemble`     — read the approved LLD handoff + HLD slice',
		'  s2: `tasks.enumerate`      — PlanTask[] (ordered / sized / dependency-labelled)',
		'  s3: `tasks.critique`       — flag missing / over-sized / mis-ordered Tasks',
		'  s4: `tasks.finalize`       — apply the critique',
		'  s5: `test-strategy.write`  — name per-Task tests + coverage',
		'  s6: `checklist.verify`     — plan audit',
		'',
		'Params are `{}` on every step. Runners read prior step outputs via the executor.',
	].join('\n');
	const userTurn = `Focus: ${intent.focus}\nEpic hash: ${epicHash}   Story: ${storyId}\nEmit the plan JSON now.`;
	const schema = {
		type: 'object',
		required: ['workflow', 'steps'],
		properties: {
			workflow:  { const: 'plan' },
			rationale: { type: 'string' },
			steps: {
				type:     'array',
				minItems: 6,
				maxItems: 6,
				items: {
					type: 'object',
					required: ['id', 'runner', 'params'],
					properties: {
						id:     { type: 'string', pattern: '^s[1-6]$' },
						runner: { enum: ['context.assemble', 'tasks.enumerate', 'tasks.critique', 'tasks.finalize', 'test-strategy.write', 'checklist.verify'] },
						params: { type: 'object' },
						note:   { type: 'string' },
					},
					additionalProperties: false,
				},
			},
		},
		additionalProperties: false,
	} as const;
	return { systemPrompt, userTurn, schema: schema as unknown as Record<string, unknown> };
}

function planSynthesizer(
	intent:      WorkflowIntent,
	stepOutputs: Readonly<Record<string, unknown>>,
): SynthesizerPrompt {
	const epicHash = requireEpicHash(intent);
	const storyId  = requireStoryId(intent);
	const systemPrompt = [
		'You are the synthesizer for the `plan` workflow.',
		'',
		'Read s5 (`test-strategy.write` — the FINAL tasks + coverage) and emit a PlanArtifact JSON matching the schema.',
		'',
		'HARD RULES:',
		'- `body.tasks` MUST be the s5 tasks verbatim (each with its `tests[]` filled).',
		'- `body.testStrategyCoverage` MUST be the s5 testStrategyCoverage verbatim.',
		'- `body.epicImpact` MUST be carried verbatim from s1.epicImpact when s1 emitted one (the Epic impact analysis of a Story whose Epic already has built Stories). Omit it when s1 has none.',
		'- `body.summary` MUST be carried verbatim from s5.summary when s5 emitted one (a `{ prose, audience? }` object). Omit it when s5 has none.',
		'- `citations[]` define the `derivedFrom` grounding ids (c1, c2, ...). Every id used in any Task\'s `derivedFrom` MUST appear in `citations[]`, and every citation MUST be referenced by at least one Task (no dead citations). Each citation grounds an LLD handoff item — cite it as { kind: "prior-artifact", ref: "LLD <storyId> <handoff item>" } or an analyze bundle from s1.',
		PATH_FORM_RULE,
	].join('\n');
	const userTurn = [
		`Focus: ${intent.focus}   Epic: ${epicHash}   Story: ${storyId}`,
		'',
		'Final tasks + coverage (s5 test-strategy.write):',
		'```json',
		JSON.stringify(stepOutputs['s5'], null, 2),
		'```',
		'',
		'Emit the PlanArtifact JSON now.',
	].join('\n');
	const schema = {
		type: 'object',
		required: ['body', 'citations'],
		properties: {
			body: {
				type: 'object',
				required: ['tasks', 'testStrategyCoverage'],
				additionalProperties: false,
				properties: {
					summary: {
						type: 'object',
						required: ['prose'],
						additionalProperties: false,
						properties: {
							prose:    { type: 'string', minLength: 1 },
							audience: { enum: ['product', 'technical'] },
						},
					},
					tasks:                { type: 'array', minItems: 1 },
					testStrategyCoverage: { type: 'array' },
					epicImpact:           epicImpactSchema,
				},
			},
			citations: {
				type: 'array',
				minItems: 1,
				items: {
					type: 'object',
					required: ['id', 'kind', 'ref'],
					properties: {
						id:         { type: 'string', pattern: '^c\\d+$' },
						kind:       { enum: ['step-output', 'analyze-bundle', 'doc', 'code', 'stakeholder', 'convention', 'prior-artifact'] },
						ref:        { type: 'string', minLength: 1 },
						quotedText: { type: 'string' },
					},
					additionalProperties: false,
				},
			},
		},
		additionalProperties: false,
	} as const;
	return { systemPrompt, userTurn, schema: schema as unknown as Record<string, unknown> };
}

function finalizePlan(
	intent:      WorkflowIntent,
	stepOutputs: Readonly<Record<string, unknown>>,
	runId:       string,
	elapsedMs:   number,
	llmResponse: Record<string, unknown>,
	model:       string,
	attribution?: ArtifactModelAttribution,
): FinalizeResult {
	if (typeof llmResponse !== 'object' || llmResponse === null) {
		return { ok: false, failure: schemaFailure(`synthesizer response is not an object`) };
	}
	const authoredBody = (llmResponse as { body?: unknown }).body;
	const citations = (llmResponse as { citations?: unknown }).citations;
	if (!isPlanBody(authoredBody)) {
		return { ok: false, failure: schemaFailure(`body does not match PlanBody shape`) };
	}
	if (!isPlanCitationArray(citations)) {
		return { ok: false, failure: schemaFailure(`citations must be an array of { id, kind, ref }`) };
	}

	// Upstream must still be approved + non-stale (gate throws otherwise);
	// the LLD supplies the plan's anchor + the coverage target.
	const epicHash = requireEpicHash(intent);
	const storyId  = requireStoryId(intent);
	const lld = requireApprovedLld(intent.repoPath, epicHash, storyId);
	// ISSUE-1b3caadf04023d33: a later Story of an Epic carries the Epic impact analysis from the first step, verbatim.
	const epicImpact = resolveEpicImpact(intent.repoPath, epicHash, storyId, stepOutputs, authoredBody.epicImpact);
	if (!epicImpact.ok) return { ok: false, failure: schemaFailure(`Epic impact analysis: ${epicImpact.reason}`) };
	const { epicImpact: _authoredImpact, ...planBodyRest } = authoredBody;
	const body: PlanBody = { ...planBodyRest, ...(epicImpact.epicImpact !== undefined ? { epicImpact: epicImpact.epicImpact } : {}) };
	// ISSUE-3a98d279 — the LABEL comes from the work item's DEFINITION HEAD, not
	// from the LLD. It previously read `lld.meta.epicSlug`, so an LLD that had
	// re-derived its own slug named the plan's folder, and a work item whose
	// definition and LLD disagreed ended up with two folders for one identity
	// segment. safeDeriveSlug stays the fallback for a work item with no definition
	// artifact to inherit from.
	const epicSlug = inheritedEpicSlug(intent.repoPath, epicHash, safeDeriveSlug(intent.focus));

	// Deterministic cross-artifact checks — the plan peers of the
	// define/LLD invariant validators.
	const graphIssues    = checkPlanTaskGraph(body.tasks, citations);
	const coverageIssues = checkTestStrategyCoverage(body.tasks, body.testStrategyCoverage, lld.body.testStrategy);
	const combined = [...graphIssues, ...coverageIssues];
	if (combined.length > 0) {
		return { ok: false, failure: { ok: false, kind: 'schema', message: 'Plan cross-artifact checks failed', details: combined } };
	}

	// S001/t4 — the work item's PLACEMENT, inherited rather than dropped. The plan
	// previously carried no `standalone` at all, so a standalone story's PLAN.md
	// landed under docs/epics while its own LLD.md sat under docs/standalone. The
	// definition artifact is the source; the LLD's own flag is the fallback.
	// Only an explicit TRUE is written: asserting false is what a prior fix removed
	// so that mergeWithPrior could carry a true value forward, and reinstating it
	// would relocate a standalone record's markdown and orphan the original.
	const standaloneFlag = inheritedStandalone(intent.repoPath, epicHash, lld.meta.standalone);

	const authored: PlanArtifact = {
		meta: {
			workflow:      'plan',
			runId,
			repoPath:      intent.repoPath,
			createdAt:     new Date().toISOString(),
			// Work-item folder anchor (sc2): a plan belongs to an Epic Story, keyed
			// on the Epic's define createdAt so it lands in the Story's folder.
			epicCreatedAt: requireEpicAnchor(intent.repoPath, epicHash),
			...(standaloneFlag === true ? { standalone: true } : {}),
			attribution:   attribution ?? singleModelAttribution(model),
			elapsedMs,
			repoIndexedAt: intent.repoIndexedAt,
			schemaVersion: PLAN_SCHEMA_VERSION,
			epicHash,
			epicSlug,
			storyId,
			lldRunId:         lld.meta.runId,
			lldEffectiveHash: lld.meta.hldEffectiveHash,
		},
		body,
		citations,
	};
	const renderedBody = renderPlanMarkdown(authored);
	const check = validateBodyAndCitations({ meta: authored.meta, body: authored.body as PlanBody, citations: authored.citations }, renderedBody);
	if (!check.ok) return { ok: false, failure: check };
	const artifact = authored;
	// sc3 (S002): the renderer emits an in-body References section (no separate append).
	const renderedMd = renderedBody;
	const renderedJson = JSON.stringify(artifact, null, 2) + '\n';
	log.info(
		{ workflow: 'plan', runId, epicHash, storyId, tasks: body.tasks.length, citations: citations.length },
		'finalizePlan: artifact ready',
	);
	return {
		ok: true,
		finalized: {
			workflow:   'plan',
			renderedMd,
			renderedJson,
			artifact,
		},
	};
}

// ---------------------------------------------------------------------------
// tracker.push / tracker.sync / tracker.post
// ---------------------------------------------------------------------------

function trackerDecomposer(intent: WorkflowIntent): DecomposerPrompt {
	const flavor = intent.workflow.split('.')[1]!;   // 'push' | 'sync' | 'post'
	const systemPrompt = [
		`You are the workflow decomposer for the \`${intent.workflow}\` workflow.`,
		'',
		'This is a COARSE HANDOFF workflow. The plan is always the SAME three steps in the SAME order:',
		'  s1: `context.assemble`   — deterministic; framework reads Epic + gh config',
		'  s2: `execute`            — LLM turn; invokes `gh` directly to perform the action',
		'  s3: `checklist.verify`   — LLM turn; audits refs against the conventions',
		'',
		'Params are `{}` on every step; the runners read prior step outputs via the executor.',
	].join('\n');
	const userTurn = `Focus: ${intent.focus}\nWorkflow: ${intent.workflow}\nEmit the plan JSON now.`;
	const schema = {
		type: 'object',
		required: ['workflow', 'steps'],
		properties: {
			workflow:  { const: intent.workflow },
			rationale: { type: 'string' },
			steps: {
				type:     'array',
				minItems: 3,
				maxItems: 3,
				items: {
					type: 'object',
					required: ['id', 'runner', 'params'],
					properties: {
						id:     { type: 'string', pattern: '^s[1-3]$' },
						runner: { enum: ['context.assemble', 'execute', 'checklist.verify'] },
						params: { type: 'object' },
						note:   { type: 'string' },
					},
					additionalProperties: false,
				},
			},
		},
		additionalProperties: false,
	} as const;
	return { systemPrompt, userTurn, schema: schema as unknown as Record<string, unknown> };
	void flavor;
}

function trackerSynthesizer(
	intent:      WorkflowIntent,
	stepOutputs: Readonly<Record<string, unknown>>,
): SynthesizerPrompt {
	const systemPrompt = [
		`You are the synthesizer for the \`${intent.workflow}\` workflow.`,
		'',
		'Emit a compact JSON with `{ refs, checklist, notes? }` where:',
		'  - `refs` is the s2 execute output verbatim.',
		'  - `checklist` is the s3 checklist.verify output verbatim.',
		'  - `notes` is an optional short human-facing note.',
		'',
		'Do NOT re-derive; just pass through.',
	].join('\n');
	const userTurn = [
		`Focus: ${intent.focus}`,
		'',
		'Step outputs:',
		'```json',
		JSON.stringify(stepOutputs, null, 2),
		'```',
		'',
		'Emit the JSON now.',
	].join('\n');
	const schema = {
		type: 'object',
		required: ['refs', 'checklist'],
		properties: {
			refs:      { type: 'object' },
			checklist: { type: 'object' },
			notes:     { type: 'string' },
		},
		additionalProperties: false,
	} as const;
	return { systemPrompt, userTurn, schema: schema as unknown as Record<string, unknown> };
}

async function finalizeTracker(
	intent:      WorkflowIntent,
	stepOutputs: Readonly<Record<string, unknown>>,
	runId:       string,
	elapsedMs:   number,
	llmResponse: Record<string, unknown>,
	model:       string,
	attribution?: ArtifactModelAttribution,
): Promise<FinalizeResult> {
	if (typeof llmResponse !== 'object' || llmResponse === null) {
		return { ok: false, failure: schemaFailure(`synthesizer response is not an object`) };
	}
	const refs      = (llmResponse as { refs?: unknown }).refs;
	const checklist = (llmResponse as { checklist?: unknown }).checklist;
	const notes     = (llmResponse as { notes?: unknown }).notes;
	if (!isTrackerChecklistResult(checklist)) {
		return { ok: false, failure: schemaFailure(`checklist must be an object with items[] + failedCount`) };
	}
	if (checklist.failedCount > 0) {
		const failed = checklist.items.filter(i => i.verdict === 'failed').map(i => i.itemId).join(', ');
		return { ok: false, failure: schemaFailure(`tracker checklist failed on: ${failed}`) };
	}

	// Type-narrow refs per workflow.
	let typedRefs: TrackerPushRefs | TrackerSyncRefs | TrackerPostRefs;
	if (intent.workflow === 'tracker.push') {
		if (!isTrackerPushRefs(refs)) return { ok: false, failure: schemaFailure(`refs do not match TrackerPushRefs`) };
		typedRefs = refs;
	} else if (intent.workflow === 'tracker.sync') {
		if (!isTrackerSyncRefs(refs)) return { ok: false, failure: schemaFailure(`refs do not match TrackerSyncRefs`) };
		typedRefs = refs;
	} else {
		if (!isTrackerPostRefs(refs)) return { ok: false, failure: schemaFailure(`refs do not match TrackerPostRefs`) };
		typedRefs = refs;
	}

	// Read gh config from the s1 output (deterministic bundle).
	const s1 = stepOutputs['s1'] as { gh?: { owner?: string; repo?: string }; epicHash?: string; epicSlug?: string; headKind?: string } | undefined;
	if (s1 === undefined || typeof s1.gh !== 'object' || typeof s1.gh.owner !== 'string' || typeof s1.gh.repo !== 'string' || typeof s1.epicHash !== 'string') {
		return { ok: false, failure: schemaFailure(`s1 context bundle is missing gh + epicHash`) };
	}
	const epicHash = s1.epicHash;
	const epicSlug = typeof s1.epicSlug === 'string' ? s1.epicSlug : epicHash;

	// Mutate the Epic artifact's meta.tracker for push + sync.
	// REVIEW round-2 HIGH-3/HIGH-4: when a pending-create claim exists, the
	// carried fence from the winning execute step is REQUIRED and is validated
	// under the claim mutex ATOMICALLY with the metadata write, the head bindings
	// and the claim release — one ownership boundary across the whole op. A
	// stale or missing fence refuses before any write; cleanup is awaited.
	const carried = (s1 as { claimFence?: unknown }).claimFence;
	const expectedFence = typeof carried === 'number' ? carried : undefined;
	// REVIEW round-7 HIGH-3: the carried fence is only meaningful together with
	// the run id that owns the claim — a replacement claim (delete-and-retry)
	// can reach the same fence number, so fence alone proves nothing.
	const carriedRunIdRaw = (s1 as { claimRunId?: unknown }).claimRunId;
	const carriedRunId = typeof carriedRunIdRaw === 'string' ? carriedRunIdRaw : undefined;
	const existingClaim = readClaim(intent.repoPath, epicHash);
	// REVIEW round-18 HIGH-1: normalize the absent discriminator — a DEF context
	// omits headKind, so 'issue' must be explicit and everything else is 'def'.
	// Kind equality is enforced in BOTH directions, first as a fail-fast check
	// here and authoritatively at the write (below + inside mutateEpicTrackerMeta),
	// so a DEF->ISSUE or ISSUE->DEF replacement mid-run cannot receive the other
	// kind's tracker meta.
	const ctxHeadKind: 'def' | 'issue' = s1.headKind === 'issue' ? 'issue' : 'def';
	const bodyMdRaw = (s1 as { epicBodyMd?: unknown }).epicBodyMd;
	const bodyMd = typeof bodyMdRaw === 'string' ? bodyMdRaw : undefined;
	const liveHead = readDefinitionHead(intent.repoPath, epicHash);
	const liveKind = liveHead?.kind ?? 'def';
	// Fail-fast pre-checks (outside the mutex). The AUTHORITATIVE re-validation
	// runs under the claim mutex at the write (round-18 HIGH-2) — a head or claim
	// swapped at the write-authority handoff is still caught there.
	if (liveKind !== ctxHeadKind) {
		return { ok: false, failure: schemaFailure(`${intent.workflow} context was assembled for a ${ctxHeadKind.toUpperCase()} head but the live head for ${epicHash} now resolves to ${liveHead === undefined ? 'no readable head' : `kind '${liveKind}'`} — refusing to persist against a changed head; re-run ${intent.workflow}`) };
	}
	if (intent.workflow !== 'tracker.post' && liveHead !== undefined && approvalStateOf(liveHead.artifact.meta) !== 'approved') {
		return { ok: false, failure: schemaFailure(`${liveKind.toUpperCase()} head for ${epicHash} is not approved at finalize — refusing to persist tracker meta into an unapproved head; re-approve and re-run`) };
	}
	// REVIEW round-6 HIGH-3 + round-16: for an ISSUE-head push, the returned
	// epicRef must (a) target the configured GitHub repository, (b) equal the
	// recovered claim's marker-verified issueRef when one was recorded, (c) keep
	// the single-issue mapping (implied s1 IS the root), and (d) equal the durable
	// ref already recorded on the head (no silent rebind). Run fail-fast here and
	// authoritatively under the mutex below via issuePushRefCheck.
	if (intent.workflow === 'tracker.push' && ctxHeadKind === 'issue') {
		const refErr = issuePushRefCheck(intent.repoPath, epicHash, s1.gh, typedRefs as TrackerPushRefs, existingClaim);
		if (refErr !== undefined) return { ok: false, failure: schemaFailure(refErr) };
		if (bodyMd !== undefined && liveHead !== undefined && renderIssueEpicBody(liveHead.artifact as IssueArtifact, epicSlug, undefined, issueArtifactId(epicHash)) !== bodyMd) {
			return { ok: false, failure: schemaFailure(`ISSUE head content changed since the push context was assembled — refusing to persist against a stale context; re-run tracker.push`) };
		}
	}
	// One ownership boundary spans claim re-read + full validation + metadata
	// write + head bindings + claim release (round-2 HIGH-3/HIGH-4). REVIEW
	// round-18 HIGH-2: the claim is re-read INSIDE the mutex so the branch
	// decision and the writes cannot be separated by a takeover, and every check
	// re-runs on fresh reads under that mutex before the first write.
	// REVIEW round-19 MED: tracker.post is report-only — its head persistence is
	// a no-op, so its audit finalization stays OUTSIDE claim persistence and
	// cleanup (no claim mutex, no guard dir, no fence requirement; a retained
	// claim must not fail a completed post).
	if (intent.workflow !== 'tracker.post') {
		const mutex = await acquireClaimMutex(intent.repoPath, epicHash);
		try {
			const claimNow = readClaim(intent.repoPath, epicHash);
			if (claimNow !== undefined && (expectedFence === undefined || carriedRunId === undefined)) {
				return { ok: false, failure: schemaFailure(`pending-create claim exists for ${epicHash} but no fence+runId was carried — refusing unverifiable persistence`) };
			}
			// REVIEW round-19 HIGH: the ISSUE push ref check runs under the SAME
			// authority on EVERY push persistence path — claim, idempotent
			// completion, and plain adoption without a claim. A durable ref
			// changed at the write-authority handoff must refuse here, not
			// restore a stale ref.
			if (intent.workflow === 'tracker.push' && ctxHeadKind === 'issue') {
				const refErr = issuePushRefCheck(intent.repoPath, epicHash, s1.gh ?? {}, typedRefs as TrackerPushRefs, claimNow);
				if (refErr !== undefined) return { ok: false, failure: schemaFailure(refErr) };
			}
			if (claimNow !== undefined) {
				// claim present: the carried fence is mandatory; the withOwnedFence
				// hold spans fence validation + re-validation + write + bindings +
				// claim release (round-2 HIGH-3: atomic ownership boundary).
				await withOwnedFence(intent.repoPath, epicHash, expectedFence ?? -1, async (lockedClaim) => {
					// round-18 HIGH-2: re-run the FULL validation under the mutation
					// authority — ref checks against the LOCKED claim and the durable
					// ref; the head kind/approval/content re-check runs inside
					// mutateEpicTrackerMeta on the same read the write uses.
					if (intent.workflow === 'tracker.push' && ctxHeadKind === 'issue') {
						const refErr = issuePushRefCheck(intent.repoPath, epicHash, s1.gh ?? {}, typedRefs as TrackerPushRefs, lockedClaim);
						if (refErr !== undefined) throw new Error(refErr);
					}
					mutateEpicTrackerMeta(intent.repoPath, epicHash, intent.workflow, typedRefs, ctxHeadKind, bodyMd);
					// Only AFTER the refs are durably persisted and the heads bound is
					// the claim released (HIGH-2) — unlink directly, we already hold the
					// mutex (releaseClaim would re-acquire and deadlock).
					if (intent.workflow === 'tracker.push') {
						unlinkSync(pendingCreatePath(intent.repoPath, epicHash));
					}
				}, carriedRunId);
			} else if (expectedFence !== undefined && intent.workflow === 'tracker.push') {
				// REVIEW round-3 HIGH-2: a run that CARRIED claim ownership must not
				// downgrade to unfenced persistence when its claim disappeared (another
				// run completed and deleted it). If the durable refs already equal what
				// this run is about to persist, that is an idempotent completion —
				// allowed. Otherwise refuse: never replace a completed publication.
				const durableEpic = unitIssueOf(intent.repoPath, epicHash);
				const pushRefs = typedRefs as TrackerPushRefs;
				if (durableEpic !== undefined && durableEpic === pushRefs.epicRef) {
					mutateEpicTrackerMeta(intent.repoPath, epicHash, intent.workflow, typedRefs, ctxHeadKind, bodyMd);
				} else {
					return { ok: false, failure: schemaFailure(`carried claim fence ${expectedFence} has no claim and durable ref ${durableEpic ?? '(none)'} != ${pushRefs.epicRef} — displaced/completed owner refused`) };
				}
			} else {
				// no claim and no carried fence: plain persistence (DEF heads, sync) —
				// still under the claim mutex, still head-validated at the write.
				mutateEpicTrackerMeta(intent.repoPath, epicHash, intent.workflow, typedRefs, ctxHeadKind, bodyMd);
			}
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			return { ok: false, failure: schemaFailure(`failed to patch Epic tracker meta: ${msg}`) };
		} finally {
			mutex.release();
		}
	}

	const artifact: TrackerArtifact = {
		meta: {
			workflow:      intent.workflow,
			runId,
			repoPath:      intent.repoPath,
			createdAt:     new Date().toISOString(),
			attribution:   attribution ?? singleModelAttribution(model),
			elapsedMs,
			repoIndexedAt: intent.repoIndexedAt,
			schemaVersion: TRACKER_SCHEMA_VERSION,
			epicHash,
			epicSlug,
		},
		body: {
			workflow:  intent.workflow as 'tracker.push' | 'tracker.sync' | 'tracker.post',
			epicSlug,
			ghOwner:   s1.gh.owner,
			ghRepo:    s1.gh.repo,
			refs:      typedRefs,
			checklist,
			...(typeof notes === 'string' ? { notes } : {}),
		},
		citations: [] as const,
	};
	const renderedMd   = renderTrackerMarkdown(artifact);
	const renderedJson = JSON.stringify(artifact, null, 2) + '\n';
	log.info(
		{ workflow: intent.workflow, runId, epicHash, refs: Object.keys(typedRefs).length },
		'finalizeTracker: artifact ready',
	);
	return {
		ok: true,
		finalized: {
			workflow:   intent.workflow as WorkflowName,
			renderedMd,
			renderedJson,
			artifact,
		},
	};
}

/** REVIEW round-18: the ISSUE push ref checks in ONE place, run both as a
 *  fail-fast pre-check at finalize and authoritatively under the claim mutex at
 *  the write (against the LOCKED claim). Returns an error message or undefined. */
function issuePushRefCheck(
	repoPath: string,
	epicHash: string,
	gh: { readonly owner?: string | undefined; readonly repo?: string | undefined },
	pushRefs: TrackerPushRefs,
	claim: { readonly issueRef?: string | undefined } | undefined,
): string | undefined {
	const m = /^([^/#\s]+)\/([^/#\s]+)#(\d+)$/.exec(pushRefs.epicRef);
	if (m === null || typeof gh.owner !== 'string' || typeof gh.repo !== 'string' || m[1] !== gh.owner || m[2] !== gh.repo) {
		return `ISSUE push epicRef '${pushRefs.epicRef}' does not target the configured GitHub repository ${gh.owner ?? '?'}/${gh.repo ?? '?'}`;
	}
	if (claim?.issueRef !== undefined && claim.issueRef !== pushRefs.epicRef) {
		return `recovered claim ref ${claim.issueRef} != returned epicRef ${pushRefs.epicRef} — refusing to persist a different issue than the marker-verified recovery`;
	}
	const s1Ref = pushRefs.storyRefs?.[IMPLIED_ISSUE_STORY_ID];
	if (s1Ref !== undefined && s1Ref !== pushRefs.epicRef) {
		return `ISSUE single-issue mapping: storyRefs.${IMPLIED_ISSUE_STORY_ID} '${s1Ref}' != epicRef '${pushRefs.epicRef}' — the implied story IS the root issue`;
	}
	// round-16: the durable ref on the head is the work item's issue identity —
	// a re-push must adopt it, never rebind to a different returned ref.
	const durableRef = unitIssueOf(repoPath, epicHash) ?? readTrackerMeta(definitionHeadJsonPath(repoPath, epicHash))?.issueRef;
	if (durableRef !== undefined && durableRef !== pushRefs.epicRef) {
		return `durable issueRef '${durableRef}' != returned epicRef '${pushRefs.epicRef}' — an ISSUE re-push must adopt the recorded issue; refusing to rebind`;
	}
	return undefined;
}

/** Merge tracker refs into the work item's head artifact's meta.tracker.
 *  ISSUE-5f9d4ab4c90c0b4c s1/t4: the head is resolved by the readable-head
 *  rule (DEF-then-ISSUE first-readable-wins, {@link definitionHeadJsonPath}),
 *  so a corrupt DEF can never be persisted into while context reads the
 *  ISSUE; zero DEF files are fabricated for an ISSUE-anchored work item.
 *  Push binds the epic and story issues on their heads and writes
 *  milestoneRef + labelsCreated; for an ISSUE head it ALSO writes the
 *  `issueRef` back (the single work-item issue) so `closeBugfixTrackerIssue`
 *  (readRecordedRef) can close at completion. Sync writes storyStatus +
 *  epicStatus + lastSyncedAt; post is a no-op at the head level. */
function mutateEpicTrackerMeta(
	repoPath:   string,
	epicHash:   string,
	workflow:   string,
	refs:       TrackerPushRefs | TrackerSyncRefs | TrackerPostRefs,
	expectedHeadKind?: string | undefined,
	expectedBodyMd?: string | undefined,
): void {
	if (workflow === 'tracker.post') return;   // no-op for post
	// REVIEW round-2 HIGH-3: fence validation now happens in withOwnedFence,
	// atomically with these writes (orchestrator finalize) — not here.
	// ISSUE-5f9d4ab4c90c0b4c s1/t4: kind-aware head — the same first-readable-wins
	// rule the context assemblers use, so persistence and reads never diverge.
	const head = readDefinitionHead(repoPath, epicHash);
	const headKind = head?.kind ?? 'def';
	// REVIEW round-18 HIGH-1/HIGH-2: FULL head validation AT THE WRITE, on the
	// SAME read the write uses — the caller holds the claim mutex, so this is
	// the authoritative boundary: (a) kind equality in both directions
	// (normalized — an absent context headKind means DEF), (b) the head must
	// still be approved, (c) an ISSUE push's content must still match the
	// assembled context. A head swapped at the write-authority handoff throws
	// here, before any write, and a push cannot release its claim afterwards.
	if (expectedHeadKind !== undefined && headKind !== expectedHeadKind) {
		throw new Error(`head kind changed since the context was assembled: expected '${expectedHeadKind}' but the live head for ${epicHash} is ${head === undefined ? 'not readable' : `kind '${headKind}'`} — refusing to persist tracker meta into a replacement head`);
	}
	if (head !== undefined && approvalStateOf(head.artifact.meta) !== 'approved') {
		throw new Error(`${headKind.toUpperCase()} head for ${epicHash} is not approved at write time — refusing to persist tracker meta into an unapproved head`);
	}
	const headJson = head !== undefined ? definitionHeadJsonPath(repoPath, epicHash) : artifactJsonPath(repoPath, defineArtifactId(epicHash));
	const raw = readFileSync(headJson, 'utf8');
	const artifact = JSON.parse(raw) as { meta?: { epicSlug?: string; tracker?: Record<string, unknown> } };
	if (artifact.meta === undefined) artifact.meta = {};
	if (artifact.meta.tracker === undefined) artifact.meta.tracker = {};
	const epicSlug = artifact.meta.epicSlug ?? epicHash;
	if (expectedHeadKind === 'issue' && expectedBodyMd !== undefined && head !== undefined
		&& renderIssueEpicBody(head.artifact as IssueArtifact, epicSlug, undefined, issueArtifactId(epicHash)) !== expectedBodyMd) {
		throw new Error(`ISSUE head content changed since the push context was assembled — refusing to persist against a stale context`);
	}
	if (workflow === 'tracker.push') {
		const push = refs as TrackerPushRefs;
		artifact.meta.tracker = {
			...artifact.meta.tracker,
			adapter:   'github',
			...(push.milestoneRef !== undefined ? { milestoneRef: push.milestoneRef } : {}),
			labelsCreated: push.labelsCreated,
			// ISSUE head: the work-item root issue doubles as the implied story's
			// issue; record it as issueRef for closeBugfixTrackerIssue.
			...(headKind === 'issue' ? { issueRef: push.epicRef } : {}),
		};
		writeArtifact(headJson, artifact, 'meta-only');
		// Framework-owned doc↔issue linkage (same as the deterministic path):
		// bind the Epic's and each Story's issue on its head, then re-render each
		// doc's markdown with a `**Tracker:**` link read from it.
		// ISSUE head: the single ref is bound on BOTH the EPIC and the implied
		// STORY-s1 head (the work-item root IS the story issue); linkDocsToIssues
		// is given the implied story so the binding lands without a DEF.
		// REVIEW round-3 MED-4: required head bindings must land before success —
		// linkDocsToIssues now reports failed bindings; a failure throws so the
		// finalize op reports failed/retryable and retains the claim.
		// REVIEW round-6 HIGH-3: for an ISSUE head the implied s1 is DERIVED from
		// the validated root ref — it wins over any storyRefs.s1 the model
		// returned (finalizeTracker refuses a mismatch before this point).
		const linkResult = linkDocsToIssues(repoPath, epicHash, epicSlug, headKind === 'issue'
			? { epicRef: push.epicRef, storyRefs: { ...push.storyRefs, [IMPLIED_ISSUE_STORY_ID]: push.epicRef } }
			: { epicRef: push.epicRef, storyRefs: push.storyRefs });
		if (!linkResult.ok) {
			throw new Error(`required head bindings failed: ${linkResult.failedBindings.join(', ')}`);
		}
		// Task tier: bind each Task issue to its Task artifact, so a re-push adopts it (and downstream `build` can find its
		// issues). A Task with no artifact has nowhere to be recorded: the approval of its plan makes them.
		if (push.taskRefs !== undefined) {
			for (const [storyId, taskRefs] of Object.entries(push.taskRefs)) {
				for (const [taskId, ref] of Object.entries(taskRefs)) {
					const head = taskHeadIdOf(repoPath, epicHash, storyId, taskId);
					if (head === undefined) { log.warn({ storyId, taskId, ref }, 'tracker.push: the Task has no Task artifact; its issue was not recorded'); continue; }
					// a Task already bound keeps its issue (a unit has exactly one)
					const bound = bindArtifact(repoPath, head, ref);
					if (!bound.ok) log.warn({ head, ref, why: bound.kind, reason: bound.reason }, 'tracker.push: the Task issue was not recorded on its Task artifact');
				}
			}
		}
		return;
	} else {
		const sync = refs as TrackerSyncRefs;
		artifact.meta.tracker = {
			...artifact.meta.tracker,
			epicStatus:   sync.epicStatus,
			storyStatus:  sync.storyStatus,
			lastSyncedAt: sync.syncedAt,
		};
	}
	writeArtifact(headJson, artifact, 'meta-only');
}

// Kept as silences — referenced above for JSDoc navigation.
export { readDefineArtifact as _readDefineArtifact };
// Test seam: the Epic tracker-meta patch (push / sync) is meta-only.
export { mutateEpicTrackerMeta as _mutateEpicTrackerMeta };
// Test seam: the tracker finalize (push/sync/post) — ISSUE-5f9d4ab4c90c0b4c s1/t4 integration tests drive it directly.
export { finalizeTracker as _finalizeTracker };

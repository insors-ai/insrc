/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Input / output shapes for `insrc_build_step` — the lean, controller-driven
 * build surface.
 *
 * The daemon does NOT edit code here. It resolves a task, runs the admission
 * gate, templatizes the implement instructions for the CONTROLLER to run, and
 * — for `validate` — runs a read-only agentic verdict session itself. Every
 * call is self-contained given the `target`; there is no state token.
 *
 * Open questions are NOT gated at build: they are resolved at the START of
 * each consuming stage on its immediate-upstream artifact (see
 * `workflow/questions.ts` + `insrc_workflow_step`). Build's upstream PLAN
 * carries no open questions.
 */

import type { BuildAdmissionRefusal } from '../../../workflow/runners/build/schemas.js';

import type { TestMappingEntry } from './test-mapping.js';

// ---------------------------------------------------------------------------
// Phases + inputs
// ---------------------------------------------------------------------------

export type BuildStepPhase = 'implement' | 'validate';

/** Standalone build context — a triage-routed Small (LLD → build) or Trivial
 *  (build only) feature. Present ⇒ the implement phase bypasses task/tracker
 *  resolution and sources its spec from the standalone LLD (Small) or the
 *  `focus` scope statement (Trivial). See `docs/plans/feature-triage-router.md`. */
export interface BuildStandaloneContext {
	readonly standalone: true;
	/** The standalone story identity (self-minted hash + `s1`). Required for
	 *  Small (locates the LLD); optional for Trivial. */
	readonly epicHash?:  string | undefined;
	readonly storyId?:   string | undefined;
	/** The scope statement — the spec for a Trivial (no-LLD) build. */
	readonly focus?:     string | undefined;
	readonly sizeClass?: string | undefined;
	readonly triageRationale?: string | undefined;
}

export interface BuildStepInputImplement {
	readonly phase:  'implement';
	/** Task identifier: `#N`, a canonical/slug hierarchical id, or `s1/t3`.
	 *  Ignored for a standalone build (spec comes from `standalone`). */
	readonly target: string;
	readonly repo?:  string;
	/** Optional epic scope. When `target` is a structural label (`s1/t3`) and the
	 *  repo's `.insrc/artifacts/` holds more than one epic, this scopes the label
	 *  to a specific epic (prefix-match). Absent → today's single-epic behaviour. */
	readonly epicHash?: string | undefined;
	/** Present for a triage-routed no-plan build. */
	readonly standalone?: BuildStandaloneContext | undefined;
}

export interface BuildStepInputValidate {
	readonly phase:  'validate';
	readonly target: string;
	readonly repo?:  string;
	/** Optional epic scope for a structural `target` in a multi-epic dir — see
	 *  `BuildStepInputImplement.epicHash`. Absent → today's behaviour. */
	readonly epicHash?: string | undefined;
	/** Present for a triage-routed no-plan (standalone) build — mirrors
	 *  `BuildStepInputImplement.standalone`. When set, validate resolves the story
	 *  identity from this context (bypassing the plan-driven task resolver) and
	 *  persists the standalone story's BUILD ledger record. Absent → plan-driven. */
	readonly standalone?: BuildStandaloneContext | undefined;
	/**
	 * OPTIONAL narrative the implementer supplies — what this build actually did,
	 * in a sentence or two. Lands on `body.summary` and renders as `## Summary`.
	 *
	 * Never synthesised: a controller that omits it produces a record with NO
	 * summary key, because a summary invented from the task list would read as a
	 * description of the work while being nothing of the kind. Empty or
	 * whitespace-only is treated as omitted.
	 */
	readonly summary?: string | undefined;
	/**
	 * OPTIONAL mapping from the Task's named tests to the test cases that carry
	 * them: for each name, the file and title of every test case, and for a
	 * live or smoke test the gate cannot run, the result and where the evidence
	 * is. The gate runs the files itself and records a result per case in the
	 * Story's test record. Omitted → the mapping stored for the Task by an
	 * earlier turn, else the file-name prefix of each test name. Ignored on the
	 * trivial standalone route, which names no tests.
	 */
	readonly tests?: readonly TestMappingEntry[] | undefined;
	/**
	 * OPTIONAL (Story e1bfe4a4 s3): the HLD, LLD and DEF records of the same Epic this build deviated from, each with what
	 * changed. Each must be an existing head of that Epic, else the turn is refused with `invalid-design-deviation` and
	 * nothing is run. Recorded on the BUILD record (the last turn that names any wins); approving the BUILD flags each.
	 */
	readonly designDeviations?: readonly DesignDeviation[] | undefined;
}

/** One design record a build deviated from, and what changed (LLD §4.3). */
export interface DesignDeviation {
	readonly artifactId: string;
	readonly change:     string;
}

export type BuildStepInput =
	| BuildStepInputImplement
	| BuildStepInputValidate;

// ---------------------------------------------------------------------------
// Outputs
// ---------------------------------------------------------------------------

/** The daemon-supplied implement prompt. The CONTROLLER executes it (edits,
 *  tests, commits) — the daemon does NOT edit here. */
export interface BuildStepImplement {
	readonly next:       'implement';
	readonly taskId:     string;
	readonly workflowId: string;
	readonly issueRef?:  string | undefined;
	readonly prompt:     string;
	/** What the Task's comment sync recorded and posted, when it ran against an issue. */
	readonly commentSync?: string | undefined;
}

/** Admission refused — the Story's plan is missing / unapproved / stale. */
export interface BuildStepRefused {
	readonly next:    'refused';
	readonly refusal: BuildAdmissionRefusal;
}

/** The daemon's read-only validation verdict for a task. */
export interface BuildStepDone {
	readonly next:    'done';
	readonly verdict: unknown;
	readonly passed:  boolean;
	/** What the Task's comment sync recorded and posted, when it ran against an issue. */
	readonly commentSync?: string | undefined;
}

export interface BuildStepError {
	readonly next:  'error';
	readonly error: {
		readonly code:      string;
		readonly message:   string;
		readonly retryable: boolean;
	};
}

export type BuildStepOutput =
	| BuildStepImplement
	| BuildStepRefused
	| BuildStepDone
	| BuildStepError;

// ---------------------------------------------------------------------------
// MCP envelope
// ---------------------------------------------------------------------------

export interface BuildStepMcpEnvelope {
	readonly content:  { readonly type: 'text'; readonly text: string }[];
	readonly isError?: boolean;
	readonly [key: string]: unknown;
}

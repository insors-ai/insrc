/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The `workflow.correct` handler: in-CLI, controller-driven repair of one hash-mismatched
 * artifact via the 'correct' lifecycle operation. Runs through the repository's durable
 * LifecycleService (sc4, s1), recording the request's person as the actor (the gate's own
 * `insrc:approval` otherwise) -- the same convention `workflow.approve` already uses.
 */

import type { DriftView } from '../workflow/amendments/staleness.js';
import { correctWorkflowTarget, hashMismatchedArtifact } from '../workflow/gates.js';
import type { WorkflowCorrectResult } from '../workflow/gates.js';
import type { LifecycleService } from '../workflow/artifact-core/lifecycle-service.js';
import { ArtifactNotFoundError } from '../workflow/artifact-core/types.js';
import { approvalActorOf } from '../workflow/artifact-core/approval-actor.js';
import { lifecycleFor } from './lifecycle-registry.js';

export interface WorkflowCorrectDeps {
	/** The repository's service. The daemon's registry by default. */
	readonly lifecycleFor?: ((repoPath: string) => LifecycleService) | undefined;
	readonly correct?:      typeof correctWorkflowTarget | undefined;
}

export async function handleWorkflowCorrect(
	params: unknown,
	deps: WorkflowCorrectDeps = {},
): Promise<WorkflowCorrectResult | { error: string }> {
	const p = (params ?? {}) as { repo?: string; artifactPath?: string; note?: string; actor?: unknown; expectedHeadHash?: string };
	// The repository whose store is written is the one the call names (the daemon's dispatcher has checked it is absolute and registered
	// and that artifactPath is inside it). It is never the daemon's INSRC_REPO and never found by walking up from the path.
	const repoPath = p.repo ?? '';
	if (repoPath.length === 0) return { error: 'workflow.correct: `repo` is required' };
	if (typeof p.artifactPath !== 'string' || p.artifactPath.length === 0) return { error: 'workflow.correct: `artifactPath` is required' };
	// Code review round 8 finding 1: expectedHeadHash is REQUIRED, not merely accepted when given --
	// an omitted digest meant nothing downstream ever checked that this call binds to a real preview the
	// user was actually shown. There is no legitimate correction call without a prior insrc_present /
	// workflow.correctionPresentable read to take this value from.
	if (typeof p.expectedHeadHash !== 'string' || p.expectedHeadHash.length === 0) {
		return { error: 'workflow.correct: `expectedHeadHash` is required -- call insrc_present first and pass the headHash it returned for this artifact' };
	}
	let lifecycle: LifecycleService;
	let actor;
	try {
		actor = approvalActorOf(p.actor);
		lifecycle = (deps.lifecycleFor ?? (r => lifecycleFor(r).service))(repoPath);
	} catch (err) {
		return { error: `workflow.correct: ${(err as Error).message}` };
	}
	try {
		return await (deps.correct ?? correctWorkflowTarget)({
			repoPath,
			artifactPath: p.artifactPath,
			...(p.note !== undefined ? { note: p.note } : {}),
			expectedHeadHash: p.expectedHeadHash,
			lifecycle,
			actor,
		});
	} catch (err) {
		// correctWorkflowTarget throws the real, named ArtifactNotFoundError for a missing artifact rather than
		// swallowing it into a refusal (gates-correct.test.ts). This plain-text IPC boundary carries only a message
		// string to the MCP caller, so the name is folded into it here -- the same convention this file already
		// uses for every other error reaching this point.
		if (err instanceof ArtifactNotFoundError) return { error: `workflow.correct: ${err.name}: ${err.message}` };
		throw err;
	}
}

/** One declared name insrc_present's pending list did not recognize, resolved to an openable record.
 *  `requestedName` is exactly the name the caller declared (for matching back against the declaration --
 *  never guessed at, since this handler resolves each requested name individually and deterministically);
 *  `artifactId` is the RESOLVED canonical id (never the caller's own alias -- a path name cannot itself be
 *  used for an evidence read, code review round 3 finding 1). `mdPath` is always empty: a correction
 *  target is never opened from its rendered document, which can be, and is, stale relative to the
 *  canonical head (gates.ts's own hashMismatchedArtifact). */
export interface CorrectionPresentable {
	readonly requestedName: string;
	readonly artifactId:    string;
	readonly mdPath:        '';
	/** The raw file hash (journal.ts's headHashOf) of the EXACT content read to decide this is presentable.
	 *  Carried forward as insrc_workflow_correct's own expectedHeadHash to bind the eventual correction call
	 *  back to this exact preview, not just to its own internal read (code review round 4 finding 3). */
	readonly headHash:      string;
	/** The exact content this headHash was computed from -- the WHOLE of what the lifecycle hash covers,
	 *  not just the body (code review round 6 finding 2). A reader renders THIS directly, never a second,
	 *  separately-timed read (workflow.deliveryEvidence) that could drift from the digest above (code
	 *  review round 6 finding 1). */
	readonly description:   string;
	readonly body:          Readonly<Record<string, unknown>>;
	readonly citations:     readonly unknown[];
	/** Story e1bfe4a4 s3: the record's drift flag, when it carries one. */
	readonly drift?:        DriftView | undefined;
}

/**
 * The `workflow.correctionPresentable` handler: which of a declared insrc_present name actually identify a
 * hash-mismatched artifact, and its real canonical id. insrc_present's own pending-approval list is curated
 * for the IDE review pane's contract (excludes TASK entirely, filters out an already-approved head) --
 * neither restriction belongs on a correction target, so insrc_present (and the VS Code review presenter,
 * through the SAME shape as its own PendingDocument) fall back to this read-only check for a name the
 * pending list does not recognize (gates.ts's own hashMismatchedArtifact). Pure filesystem reads; writes
 * nothing.
 */
export function handleWorkflowCorrectionPresentable(params: unknown): { readonly presentable: readonly CorrectionPresentable[] } | { readonly error: string } {
	const p = (params ?? {}) as { repo?: string; names?: unknown };
	const repoPath = p.repo ?? '';
	if (repoPath.length === 0) return { error: 'workflow.correctionPresentable: `repo` is required' };
	if (!Array.isArray(p.names) || p.names.some(n => typeof n !== 'string' || n.length === 0)) {
		return { error: 'workflow.correctionPresentable: `names` must be a list of non-empty strings' };
	}
	const names = p.names as string[];
	const presentable: CorrectionPresentable[] = [];
	for (const name of names) {
		const found = hashMismatchedArtifact(repoPath, name);
		if (found !== undefined) {
			presentable.push({
				requestedName: name, artifactId: found.artifactId, mdPath: '', headHash: found.headHash,
				description: found.description, body: found.body, citations: found.citations,
				...(found.drift !== undefined ? { drift: found.drift } : {}),
			});
		}
	}
	return { presentable };
}

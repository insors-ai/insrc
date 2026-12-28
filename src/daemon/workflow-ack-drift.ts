/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The `workflow.ackDrift` handler (Story e1bfe4a4e63b6e95/s3, sc4 DriftResolution 'acknowledged'): clear one record's
 * drift flag with a reason through the existing 'ack-stale' lifecycle operation. Human-gated by its caller
 * (insrc_present, then an explicit in-chat yes) and bound to the head bytes the user was shown: `expectedHeadHash` is
 * the headDigests (pending record) or revisionDigests (approved record) entry insrc_present returned, re-checked by
 * the store under the record's lock. The status never changes. Every refusal leaves the head and its log unchanged.
 */

import { readFileSync } from 'node:fs';

import { artifactJsonPath } from '../workflow/storage.js';
import { decodeArtifactHead } from '../workflow/artifact-core/decode.js';
import { headHashOf } from '../workflow/artifact-core/journal.js';
import { approvalActorOf } from '../workflow/artifact-core/approval-actor.js';
import { ArtifactNotFoundError, IllegalTransitionError, LifecycleConflictError } from '../workflow/artifact-core/types.js';
import type { Staleness, Status } from '../workflow/artifact-core/types.js';
import type { LifecycleService } from '../workflow/artifact-core/lifecycle-service.js';
import { lifecycleFor } from './lifecycle-registry.js';
import { endTargetId } from './workflow-end.js';

/** sc4 DriftResolution for an acknowledgement, plus what the caller needs to report it. */
export interface DriftResolution {
	readonly flaggedArtifactId: string;
	readonly resolution:        'acknowledged';
	readonly reason:            string;
	readonly resolvedAt:        string;
	/** The flag that was cleared: its cause and when it was raised. */
	readonly cleared:           Staleness;
	/** Unchanged by an acknowledgement. */
	readonly status:            Status;
}

export type AckDriftRefusal =
	| { readonly error: 'confirmation-required'; readonly detail: string }
	| { readonly error: 'head-changed'; readonly detail: string; readonly currentHeadHash: string }
	| { readonly error: 'not-flagged'; readonly detail: string }
	| { readonly error: 'invalid-request'; readonly detail: string };

export interface WorkflowAckDriftDeps {
	/** The repository's service. The daemon's registry by default. */
	readonly lifecycleFor?: ((repoPath: string) => LifecycleService) | undefined;
}

const nonBlank = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;

function headChanged(repoPath: string, id: string): AckDriftRefusal {
	let current = 'absent';
	try { current = headHashOf(readFileSync(artifactJsonPath(repoPath, id), 'utf8')); } catch { /* reported as absent */ }
	return { error: 'head-changed', detail: `${id} changed after it was presented; present it again`, currentHeadHash: current };
}

export async function handleWorkflowAckDrift(params: unknown, deps: WorkflowAckDriftDeps = {}): Promise<DriftResolution | AckDriftRefusal | { error: string }> {
	const p = (params ?? {}) as { repo?: unknown; artifactPath?: unknown; expectedHeadHash?: unknown; reason?: unknown; actor?: unknown };
	const invalid = (detail: string): AckDriftRefusal => ({ error: 'invalid-request', detail });
	if (!nonBlank(p.repo)) return invalid('`repo` is required');
	if (!nonBlank(p.artifactPath)) return invalid('`artifactPath` is required');
	if (!nonBlank(p.reason)) return invalid('a non-blank `reason` is required: it is recorded on the acknowledgement');
	if (!nonBlank(p.expectedHeadHash)) {
		return { error: 'confirmation-required', detail: 'call insrc_present first and pass the digest it returned for this record (headDigests or revisionDigests) as `expectedHeadHash`' };
	}
	const repoPath = p.repo;
	const reason = p.reason.trim();
	const expectedHeadHash = p.expectedHeadHash;

	let lifecycle: LifecycleService;
	let actor;
	let id: string;
	let bytes: string;
	let stale: Staleness | undefined;
	try {
		actor = approvalActorOf(p.actor);
		lifecycle = (deps.lifecycleFor ?? (r => lifecycleFor(r).service))(repoPath);
		id = endTargetId(repoPath, p.artifactPath);
		const path = artifactJsonPath(repoPath, id);
		try { bytes = readFileSync(path, 'utf8'); }
		catch (err) {
			if ((err as NodeJS.ErrnoException).code === 'ENOENT') throw new ArtifactNotFoundError(`no head for ${id} at ${path}`);
			throw err;
		}
		stale = decodeArtifactHead(id, bytes).artifact.lifecycle.stale;
	} catch (err) {
		return { error: `workflow.ackDrift: ${(err as Error).name}: ${(err as Error).message}` };
	}

	if (stale === undefined) return { error: 'not-flagged', detail: `${id} carries no drift flag` };
	// Checked here as well as under the lock, so a stale call is refused before anything else is judged.
	if (headHashOf(bytes) !== expectedHeadHash) return headChanged(repoPath, id);

	try {
		const seen = await lifecycle.inspect(id);
		if (seen !== undefined && !seen.integrity.ok) throw new LifecycleConflictError(id, seen.integrity.reason);
		const done = await lifecycle.apply(id, 'ack-stale', actor, { reason, expectedHeadHash });
		return {
			flaggedArtifactId: id,
			resolution: 'acknowledged',
			reason,
			resolvedAt: new Date().toISOString(),
			cleared: stale,
			status: done.lifecycle.status,
		};
	} catch (err) {
		if (err instanceof LifecycleConflictError && err.reason === 'head-changed-after-stage') return headChanged(repoPath, id);
		if (err instanceof IllegalTransitionError) {
			// the flag was cleared, or the record ended, between the read and the lock
			return { error: 'not-flagged', detail: `${id}: ${err.message}` };
		}
		if (err instanceof LifecycleConflictError || err instanceof ArtifactNotFoundError) {
			return { error: `workflow.ackDrift: ${err.name}: ${err.message}` };
		}
		throw err;
	}
}

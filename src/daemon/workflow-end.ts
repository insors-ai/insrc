/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The `workflow.end` handler (Story e1bfe4a4e63b6e95/s1, sc2): end one open record as withdrawn (with a reason) or
 * superseded (naming its replacement) through the existing 'withdraw' / 'supersede' lifecycle operations. The call is
 * human-gated by its caller (insrc_present, then an explicit in-chat yes) and bound to the head bytes the user was
 * shown: `expectedHeadHash` is the digest insrc_present returned, re-checked by the store under the record's lock.
 * Nothing follows an end: no approve follow-on, tracker push, commit or chain advance. Every refusal leaves the head
 * and its change log unchanged.
 */

import { existsSync, readFileSync } from 'node:fs';
import { basename } from 'node:path';

import { jsonPathForMd } from '../workflow/gates.js';
import { ArtifactIds } from '../workflow/artifact-ids.js';
import { artifactJsonPath } from '../workflow/storage.js';
import { decodeArtifactHead } from '../workflow/artifact-core/decode.js';
import { headHashOf } from '../workflow/artifact-core/journal.js';
import { approvalActorOf } from '../workflow/artifact-core/approval-actor.js';
import { ArtifactNotFoundError, IllegalTransitionError, LifecycleConflictError } from '../workflow/artifact-core/types.js';
import type { Reference, Status } from '../workflow/artifact-core/types.js';
import type { LifecycleService } from '../workflow/artifact-core/lifecycle-service.js';
import type { FollowOnOutcome } from '../workflow/gates.js';
import type { BugfixNextCall } from '../workflow/bugfix/types.js';
import { lifecycleFor } from './lifecycle-registry.js';

export interface EndRecordResult {
	readonly artifactId:    string;
	readonly status:        'withdrawn' | 'superseded';
	readonly supersededBy?: string | undefined;
	readonly revision:      number;
}

export type EndRecordRefusal =
	| { readonly error: 'confirmation-required'; readonly detail: string }
	| { readonly error: 'head-changed'; readonly detail: string; readonly currentHeadHash: string }
	| { readonly error: 'not-endable'; readonly detail: string; readonly currentStatus: string }
	| { readonly error: 'replacement-not-found'; readonly detail: string }
	| { readonly error: 'invalid-request'; readonly detail: string };

export interface WorkflowEndDeps {
	/** The repository's service. The daemon's registry by default. */
	readonly lifecycleFor?: ((repoPath: string) => LifecycleService) | undefined;
}

/** The statuses a record can still be ended from: open, and never approved. */
export const ENDABLE: readonly Status[] = ['draft', 'pending-review', 'rejected'];

const nonBlank = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;

/** The artifact id a request names: a bare id, or a repo-relative / absolute path of its .json, .md or .html. */
export function endTargetId(repoPath: string, artifactPath: string): string {
	if (ArtifactIds.parse(artifactPath) !== undefined) return artifactPath;
	const absolute = artifactPath.startsWith('/') ? artifactPath : `${repoPath}/${artifactPath}`;
	if ((artifactPath.endsWith('.md') || artifactPath.endsWith('.html')) && !existsSync(absolute)) {
		throw new ArtifactNotFoundError(`no record for '${artifactPath}' -- the file itself does not exist`);
	}
	return basename(jsonPathForMd(absolute)).replace(/\.json$/, '');
}

function readHead(repoPath: string, id: string): string {
	const path = artifactJsonPath(repoPath, id);
	try { return readFileSync(path, 'utf8'); }
	catch (err) {
		if ((err as NodeJS.ErrnoException).code === 'ENOENT') throw new ArtifactNotFoundError(`no head for ${id} at ${path}`);
		throw err;
	}
}

export async function handleWorkflowEnd(params: unknown, deps: WorkflowEndDeps = {}): Promise<EndRecordResult | EndRecordRefusal | { error: string }> {
	const p = (params ?? {}) as { repo?: unknown; artifactPath?: unknown; expectedHeadHash?: unknown; op?: unknown; reason?: unknown; supersededBy?: unknown; actor?: unknown };
	const invalid = (detail: string): EndRecordRefusal => ({ error: 'invalid-request', detail });
	if (!nonBlank(p.repo)) return invalid('`repo` is required');
	if (!nonBlank(p.artifactPath)) return invalid('`artifactPath` is required');
	if (p.op !== 'withdraw' && p.op !== 'supersede') return invalid("`op` must be 'withdraw' or 'supersede'");
	if (p.op === 'withdraw' && !nonBlank(p.reason)) return invalid('withdraw needs a non-blank `reason`');
	if (p.op === 'supersede' && !nonBlank(p.supersededBy)) return invalid('supersede needs `supersededBy`');
	if (p.reason !== undefined && typeof p.reason !== 'string') return invalid('`reason` must be a string');
	if (!nonBlank(p.expectedHeadHash)) {
		return { error: 'confirmation-required', detail: 'call insrc_present first and pass the headHash it returned for this record as `expectedHeadHash`' };
	}
	const repoPath = p.repo;
	const op = p.op;
	const expectedHeadHash = p.expectedHeadHash;

	let lifecycle: LifecycleService;
	let actor;
	let id: string;
	let bytes: string;
	let status: Status;
	try {
		actor = approvalActorOf(p.actor);
		lifecycle = (deps.lifecycleFor ?? (r => lifecycleFor(r).service))(repoPath);
		id = endTargetId(repoPath, p.artifactPath);
		bytes = readHead(repoPath, id);
		status = decodeArtifactHead(id, bytes).artifact.lifecycle.status;
	} catch (err) {
		return { error: `workflow.end: ${(err as Error).name}: ${(err as Error).message}` };
	}

	if (!ENDABLE.includes(status)) {
		return { error: 'not-endable', detail: `${id} is ${status}; only a draft, pending-review or rejected record can be ended`, currentStatus: status };
	}
	// Checked here as well as under the lock, so a stale call is refused before anything else is judged.
	if (headHashOf(bytes) !== expectedHeadHash) {
		return { error: 'head-changed', detail: `${id} changed after it was presented; present it again`, currentHeadHash: headHashOf(bytes) };
	}

	let supersededBy: Reference | undefined;
	if (op === 'supersede') {
		const target = p.supersededBy as string;
		const kind = ArtifactIds.parse(target)?.kind;
		if (kind === undefined) return { error: 'replacement-not-found', detail: `'${target}' is not an artifact id` };
		if (target === id) return { error: 'replacement-not-found', detail: `${id} cannot supersede itself` };
		if (!existsSync(artifactJsonPath(repoPath, target))) return { error: 'replacement-not-found', detail: `${target} has no head in this repository` };
		supersededBy = { entityId: target, type: kind, relation: 'supersedes' };
	}

	try {
		// A head one content change past its log (written outside the store) is adopted by the bound apply below, as approval does.
		const seen = await lifecycle.inspect(id, { adoptable: true });
		if (seen !== undefined && !seen.integrity.ok) throw new LifecycleConflictError(id, seen.integrity.reason);
		const reason = typeof p.reason === 'string' && p.reason.trim().length > 0 ? p.reason : undefined;
		const done = await lifecycle.apply(id, op, actor, {
			...(reason !== undefined ? { reason } : {}),
			...(supersededBy !== undefined ? { supersededBy } : {}),
			expectedHeadHash,
		});
		return {
			artifactId: id,
			status: op === 'withdraw' ? 'withdrawn' : 'superseded',
			...(supersededBy !== undefined ? { supersededBy: supersededBy.entityId } : {}),
			revision: done.lifecycle.revision.number,
		};
	} catch (err) {
		if (err instanceof LifecycleConflictError && err.reason === 'head-changed-after-stage') {
			let current = 'absent';
			try { current = headHashOf(readFileSync(artifactJsonPath(repoPath, id), 'utf8')); } catch { /* reported as absent */ }
			return { error: 'head-changed', detail: `${id} changed after it was presented; present it again`, currentHeadHash: current };
		}
		if (err instanceof IllegalTransitionError) {
			let current = 'unknown';
			try { current = decodeArtifactHead(id, readFileSync(artifactJsonPath(repoPath, id), 'utf8')).artifact.lifecycle.status; } catch { /* reported as unknown */ }
			return { error: 'not-endable', detail: err.message, currentStatus: current };
		}
		if (err instanceof LifecycleConflictError || err instanceof ArtifactNotFoundError) {
			return { error: `workflow.end: ${err.name}: ${err.message}` };
		}
		throw err;
	}
}

export interface ResumeDeferredResult {
	readonly artifactId: string;
	readonly revision:   number;
	readonly nextCall?:  BugfixNextCall | undefined;
	readonly followOn:   FollowOnOutcome;
}

export type ResumeDeferredRefusal =
	| { readonly error: 'confirmation-required'; readonly detail: string }
	| { readonly error: 'head-changed'; readonly detail: string; readonly currentHeadHash: string }
	| { readonly error: 'not-deferred'; readonly detail: string; readonly currentStatus: string }
	| { readonly error: 'invalid-request'; readonly detail: string };

export interface WorkflowResumeDeps extends WorkflowEndDeps {
	/** The advance the resumed ISSUE gets: the one its deferred approval skipped. The daemon binds parent inference to its graph. */
	readonly advance: (jsonPath: string, repoPath: string) => Promise<{ readonly followOn: FollowOnOutcome; readonly nextCall?: BugfixNextCall | undefined }>;
}

/**
 * The `workflow.resumeDeferred` handler (Story e1bfe4a4e63b6e95/s1, sc2 resumeDeferred via AMD-e1bfe4a4e63b6e95-1): clear a
 * deferred ISSUE's deferral with the 'resume' lifecycle operation, bound to the head digest insrc_present returned, then run
 * the bugfix advance its approval skipped. An advance failure is reported in `followOn`; the deferral stays cleared.
 */
export async function handleWorkflowResumeDeferred(params: unknown, deps: WorkflowResumeDeps): Promise<ResumeDeferredResult | ResumeDeferredRefusal | { error: string }> {
	const p = (params ?? {}) as { repo?: unknown; artifactPath?: unknown; expectedHeadHash?: unknown; actor?: unknown };
	if (!nonBlank(p.repo)) return { error: 'invalid-request', detail: '`repo` is required' };
	if (!nonBlank(p.artifactPath)) return { error: 'invalid-request', detail: '`artifactPath` is required' };
	if (!nonBlank(p.expectedHeadHash)) {
		return { error: 'confirmation-required', detail: 'call insrc_present first and pass the headHash it returned for this record as `expectedHeadHash`' };
	}
	const repoPath = p.repo;
	const expectedHeadHash = p.expectedHeadHash;

	let lifecycle: LifecycleService;
	let actor;
	let id: string;
	let bytes: string;
	let status: Status;
	let deferral: string | undefined;
	try {
		actor = approvalActorOf(p.actor);
		lifecycle = (deps.lifecycleFor ?? (r => lifecycleFor(r).service))(repoPath);
		id = endTargetId(repoPath, p.artifactPath);
		bytes = readHead(repoPath, id);
		const lc = decodeArtifactHead(id, bytes).artifact.lifecycle;
		status = lc.status;
		deferral = lc.approval?.deferral?.reason;
	} catch (err) {
		return { error: `workflow.resumeDeferred: ${(err as Error).name}: ${(err as Error).message}` };
	}
	if (ArtifactIds.parse(id)?.kind !== 'ISSUE' || status !== 'approved' || deferral === undefined) {
		return { error: 'not-deferred', detail: `${id} is not an approved ISSUE whose approval is deferred`, currentStatus: status };
	}
	if (headHashOf(bytes) !== expectedHeadHash) {
		return { error: 'head-changed', detail: `${id} changed after it was presented; present it again`, currentHeadHash: headHashOf(bytes) };
	}

	let revision: number;
	try {
		const seen = await lifecycle.inspect(id);
		if (seen !== undefined && !seen.integrity.ok) throw new LifecycleConflictError(id, seen.integrity.reason);
		revision = (await lifecycle.apply(id, 'resume', actor, { expectedHeadHash })).lifecycle.revision.number;
	} catch (err) {
		if (err instanceof LifecycleConflictError && err.reason === 'head-changed-after-stage') {
			let current = 'absent';
			try { current = headHashOf(readFileSync(artifactJsonPath(repoPath, id), 'utf8')); } catch { /* reported as absent */ }
			return { error: 'head-changed', detail: `${id} changed after it was presented; present it again`, currentHeadHash: current };
		}
		if (err instanceof IllegalTransitionError) {
			let current = 'unknown';
			try { current = decodeArtifactHead(id, readFileSync(artifactJsonPath(repoPath, id), 'utf8')).artifact.lifecycle.status; } catch { /* reported as unknown */ }
			return { error: 'not-deferred', detail: err.message, currentStatus: current };
		}
		if (err instanceof LifecycleConflictError || err instanceof ArtifactNotFoundError) {
			return { error: `workflow.resumeDeferred: ${err.name}: ${err.message}` };
		}
		throw err;
	}

	// The deferral is cleared and stays cleared: a failed advance is reported, never undone.
	const jsonPath = artifactJsonPath(repoPath, id);
	let advanced: { readonly followOn: FollowOnOutcome; readonly nextCall?: BugfixNextCall | undefined };
	try { advanced = await deps.advance(jsonPath, repoPath); }
	catch (err) { advanced = { followOn: { kind: 'bugfix-advance', artifactPath: jsonPath, ok: false, note: err instanceof Error ? err.message : String(err) } }; }
	return { artifactId: id, revision, followOn: advanced.followOn, ...(advanced.nextCall !== undefined ? { nextCall: advanced.nextCall } : {}) };
}

/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The `workflow.revise` handler (Story e1bfe4a4e63b6e95/s2, ac3): the supported path for revising an authored record's
 * content. The caller sends the record's whole new body (and optionally its citations) with a reason; the body is checked
 * the way the stage that writes the kind checks it (its page renderer accepts it and the synthesize-time scope, citation
 * and path-form check passes), then written through LifecycleService.updateContent, which returns the record to draft
 * with a new revision and an 'update' change-log entry carrying the reason. The page is re-rendered from the new body.
 *
 * Human-gated by its caller (insrc_present, then an explicit in-chat yes) and bound to the head bytes the user was shown
 * (sc1): `expectedHeadHash` is the digest insrc_present returned, re-checked by the store under the record's lock. It
 * never approves: the revised record is approved only by a later insrc_workflow_approve. Every refusal writes nothing.
 */

import { driftViewOf, type DriftView } from '../workflow/amendments/staleness.js';
import { existsSync, readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';

import { ArtifactIds } from '../workflow/artifact-ids.js';
import type { ArtifactIdKind } from '../workflow/artifact-ids.js';
import { renderExtendMarkdown } from '../workflow/artifacts/extend.js';
import { checkConstraintCoverage, checkStoryDependencyGraph, isDefineBody } from '../workflow/artifacts/define.js';
import { isHldBody } from '../workflow/artifacts/hld.js';
import { isLldBody } from '../workflow/artifacts/lld.js';
import type { ExtendArtifact } from '../workflow/artifacts/extend.js';
import { isIssueBody, renderIssueMarkdown } from '../workflow/artifacts/issue.js';
import type { IssueArtifact } from '../workflow/artifacts/issue.js';
import { checkPlanTaskGraph, isPlanBody, renderPlanMarkdown } from '../workflow/artifacts/plan.js';
import type { PlanArtifact } from '../workflow/artifacts/plan.js';
import { isSpecBody, renderSpecMarkdown } from '../workflow/artifacts/spec.js';
import type { SpecArtifact } from '../workflow/artifacts/spec.js';
import type { DefineArtifact } from '../workflow/artifacts/define.js';
import type { HldArtifact } from '../workflow/artifacts/hld.js';
import type { LldArtifact } from '../workflow/artifacts/lld.js';
import { renderDefinePage, renderDefinePageWithNotes, renderHldPage, renderLldPage } from '../workflow/record-pages.js';
import { renderCitationBlock, validateBodyAndCitations } from '../workflow/synthesizer.js';
import {
	artifactJsonPath, defineArtifactPaths, extendArtifactPaths, hldArtifactPaths, issueArtifactPaths, lldArtifactPaths, planArtifactPaths,
	specArtifactPaths, workItemAnchorCreatedAt, workItemKindOf, writeAtomic,
} from '../workflow/storage.js';
import type { WorkflowArtifact } from '../workflow/types.js';
import { decodeArtifactHead } from '../workflow/artifact-core/decode.js';
import { headHashOf } from '../workflow/artifact-core/journal.js';
import { approvalActorOf } from '../workflow/artifact-core/approval-actor.js';
import { ArtifactNotFoundError, LifecycleConflictError } from '../workflow/artifact-core/types.js';
import type { Status } from '../workflow/artifact-core/types.js';
import type { LifecycleService } from '../workflow/artifact-core/lifecycle-service.js';
import { getLogger } from '../shared/logger.js';
import { ENDABLE, endTargetId } from './workflow-end.js';
import { lifecycleFor } from './lifecycle-registry.js';

const log = getLogger('workflow-revise');

export interface ReviseRecordResult {
	readonly artifactId: string;
	readonly status:     'draft';
	readonly revision:   number;
	readonly headHash:   string;
}

export type ReviseRecordRefusal =
	| { readonly error: 'confirmation-required'; readonly detail: string }
	| { readonly error: 'head-changed'; readonly detail: string; readonly currentHeadHash: string }
	| { readonly error: 'not-revisable'; readonly detail: string; readonly currentStatus?: string | undefined }
	| { readonly error: 'invalid-body'; readonly detail: string }
	| { readonly error: 'integrity'; readonly detail: string }
	| { readonly error: 'no-change'; readonly detail: string }
	| { readonly error: 'invalid-request'; readonly detail: string };

/** The page re-render failed after the content write: the head holds the new draft revision, the page is stale. */
export interface RevisePageFailure {
	readonly error:      'page-render-failed';
	readonly detail:     string;
	readonly page:       string;
	readonly artifactId: string;
	readonly revision:   number;
	readonly headHash:   string;
}

export interface WorkflowReviseDeps {
	/** The repository's service. The daemon's registry by default. */
	readonly lifecycleFor?: ((repoPath: string) => LifecycleService) | undefined;
	/** Writes the re-rendered page. writeAtomic by default; a test replaces it to fail the render. */
	readonly writePage?: ((path: string, text: string) => void) | undefined;
}

/** Statuses a record cannot be revised from: ended, completed, or held by a signoff. */
const NOT_REVISABLE_STATUSES: readonly Status[] = ['completed', 'withdrawn', 'superseded', 'in-signoff', 'signed-off'];

/** The page text; `repoPath` (when the page is written) lets a Define page keep its approved definition notes. */
type Page = (artifact: WorkflowArtifact<Record<string, unknown>>, repoPath?: string) => string;

interface Revisable {
	/** The top-level body fields the kind's readers and renderer rely on (named in a refusal). */
	readonly required: readonly string[];
	/** The kind's own body type guard, the one its readers use. */
	readonly guard:    (body: unknown) => boolean;
	/** False for a kind whose stage does not run the synthesize-time scope/citation/path check (an extension). */
	readonly stageCheck?: boolean | undefined;
	/** Further checks the kind's stage runs (a plan's task graph, a Define's story graph and constraint coverage), as problems; none when empty. */
	readonly extra?:   ((body: Record<string, unknown>, citations: readonly unknown[]) => readonly string[]) | undefined;
	/** The page text, as the stage that writes the kind renders it. */
	readonly page:     Page;
	/** The page's path, from the head's meta. */
	readonly mdPath:   (repoPath: string, meta: Readonly<Record<string, unknown>>) => string;
}

const str = (meta: Readonly<Record<string, unknown>>, k: string): string => String(meta[k]);
const folder = (meta: Readonly<Record<string, unknown>>) => ({
	anchor: workItemAnchorCreatedAt(meta as { epicCreatedAt?: string }),
	kind:   workItemKindOf(meta as { standalone?: boolean }),
	slug:   typeof meta['epicSlug'] === 'string' ? meta['epicSlug'] : undefined,
});

/** The authored kinds a person can revise. Generated and bookkeeping kinds (BUILD, TESTS, TASKS, TASK, STORY, EPIC, CR, AMD, RECEIPTS, DIAG) are not. */
const REVISABLE: Readonly<Partial<Record<ArtifactIdKind, Revisable>>> = {
	DEF: {
		required: ['problem', 'stories'],
		guard: isDefineBody,
		extra: body => [...checkStoryDependencyGraph((body as unknown as DefineArtifact['body']).stories), ...checkConstraintCoverage(body as unknown as DefineArtifact['body'])],
		page: (a, repo) => repo === undefined ? renderDefinePage(a as unknown as DefineArtifact) : renderDefinePageWithNotes(repo, a as unknown as DefineArtifact),
		mdPath: (r, m) => { const f = folder(m); return defineArtifactPaths(r, str(m, 'epicHash'), f.anchor, f.kind, f.slug).md; },
	},
	HLD: {
		required: ['frameworkSummary', 'sharedContracts'],
		guard: isHldBody,
		page: a => renderHldPage(a as unknown as HldArtifact),
		mdPath: (r, m) => { const f = folder(m); return hldArtifactPaths(r, str(m, 'epicHash'), f.anchor, f.kind, f.slug).md; },
	},
	LLD: {
		required: ['chosenAlternative'],
		guard: isLldBody,
		page: a => renderLldPage(a as unknown as LldArtifact),
		mdPath: (r, m) => { const f = folder(m); return lldArtifactPaths(r, str(m, 'epicHash'), str(m, 'storyId'), f.anchor, f.kind, f.slug).md; },
	},
	PLAN: {
		required: ['tasks'],
		guard: isPlanBody,
		extra: (body, citations) => checkPlanTaskGraph((body as unknown as PlanArtifact['body']).tasks, citations as PlanArtifact['citations']),
		page: a => renderPlanMarkdown(a as unknown as PlanArtifact),
		mdPath: (r, m) => { const f = folder(m); return planArtifactPaths(r, str(m, 'epicHash'), str(m, 'storyId'), f.anchor, f.kind, f.slug).md; },
	},
	ISSUE: {
		required: ['title', 'reproduction', 'rootCause', 'fixIntent'],
		guard: isIssueBody,
		page: a => renderIssueMarkdown(a as unknown as IssueArtifact) + renderCitationBlock((a as unknown as IssueArtifact).citations),
		mdPath: (r, m) => { const f = folder(m); return issueArtifactPaths(r, str(m, 'issueHash'), f.anchor, f.kind, f.slug).md; },
	},
	EXT: {
		required: ['scope', 'addedStory', 'amendmentId'],
		guard: isExtendBody,
		// the extend stage renders and writes its page without the synthesize-time check, which refuses the page's own code fence
		stageCheck: false,
		page: a => renderExtendMarkdown(a as unknown as ExtendArtifact),
		mdPath: (r, m) => { const f = folder(m); return extendArtifactPaths(r, str(m, 'epicHash'), str(m, 'storyId'), f.anchor, f.kind, f.slug).md; },
	},
	SPEC: {
		required: ['category', 'intent', 'scopeBoundary', 'nonGoals', 'decisions'],
		guard: isSpecBody,
		page: a => renderSpecMarkdown(a as unknown as SpecArtifact) + renderCitationBlock((a as unknown as SpecArtifact).citations),
		mdPath: (r, m) => { const f = folder(m); return specArtifactPaths(r, str(m, 'specHash'), f.anchor, f.kind, f.slug).md; },
	},
};

/** An extension's body: there is no exported guard for it, so the fields its readers use are checked here. */
function isExtendBody(v: unknown): boolean {
	if (typeof v !== 'object' || v === null) return false;
	const r = v as Record<string, unknown>;
	const story = r['addedStory'] as Record<string, unknown> | undefined;
	return ['XS', 'S', 'M', 'L', 'XL'].includes(r['scope'] as string) && typeof r['amendmentId'] === 'string' && r['amendmentId'].length > 0
		&& typeof story === 'object' && story !== null && typeof story['id'] === 'string' && typeof story['title'] === 'string';
}

const nonBlank = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Why `body` (with `citations`) is not a valid body of `kind`, or undefined when it is. Checked as the kind's stage checks it. */
function bodyProblem(spec: Revisable, meta: Readonly<Record<string, unknown>>, body: Record<string, unknown>, citations: readonly unknown[]): string | undefined {
	const missing = spec.required.filter(k => body[k] === undefined || body[k] === null);
	if (missing.length > 0) return `the body is missing ${missing.map(k => `\`${k}\``).join(', ')}`;
	if (!spec.guard(body)) return 'the body does not match its kind\'s shape (a field has the wrong type or is empty)';
	let extra: readonly string[];
	try { extra = spec.extra?.(body, citations) ?? []; }
	catch (err) { return `the body fails its stage's checks: ${(err as Error).message}`; }
	if (extra.length > 0) return extra.join('; ');
	const artifact = { meta, body, citations } as unknown as WorkflowArtifact<Record<string, unknown>>;
	let rendered: string;
	try { rendered = spec.page(artifact); }
	catch (err) { return `the body does not render as its kind: ${(err as Error).message}`; }
	if (spec.stageCheck === false) return undefined;
	const check = validateBodyAndCitations(artifact, rendered);
	return check.ok ? undefined : `the body fails its stage's check: ${'reason' in check ? String(check.reason) : JSON.stringify(check)}`;
}

/** An approved record insrc_present can show for revision: its digest and the exact content that digest covers. */
export interface RevisionPresentable {
	readonly requestedName: string;
	readonly artifactId:    string;
	readonly headHash:      string;
	readonly status:        Status;
	readonly description:   string;
	readonly body:          Readonly<Record<string, unknown>>;
	readonly citations:     readonly unknown[];
	/** Story e1bfe4a4 s3: the record's drift flag, when it carries one. */
	readonly drift?:        DriftView | undefined;
	/** false for a completed record listed only because it carries a drift flag: it can be acknowledged
	 *  (insrc_workflow_ack_drift), never revised. Absent for an approved, revisable record. */
	readonly revisable?:    false | undefined;
	/** ISSUE-e6fe1bd40fa2d434: true for an open Epic or Story unit record (no document, never approvable), listed only so
	 *  insrc_workflow_end can end it. Absent for every other record. */
	readonly endOnly?:      true | undefined;
}

/** Unit records insrc_present lists as endable only: they have no document and are never approved, so the pending list leaves them out. */
const END_ONLY_UNITS: readonly string[] = ['EPIC', 'STORY'];

/**
 * The `workflow.revisionPresentable` handler: which declared insrc_present names identify an APPROVED record of a kind
 * workflow.revise accepts. insrc_present's pending list leaves approved records out, so without this read a record that
 * is approved -- the one revise exists for -- could never be shown with a digest to bind the revision to. The answer
 * carries the head digest and the description/body/citations read from the same bytes, so the summary the user says
 * yes to is the content the digest covers. Pure reads; writes nothing; approves nothing.
 */
export function handleWorkflowRevisionPresentable(params: unknown): { readonly presentable: readonly RevisionPresentable[] } | { readonly error: string } {
	const p = (params ?? {}) as { repo?: unknown; names?: unknown };
	if (!nonBlank(p.repo)) return { error: 'workflow.revisionPresentable: `repo` is required' };
	if (!Array.isArray(p.names) || p.names.some(n => !nonBlank(n))) {
		return { error: 'workflow.revisionPresentable: `names` must be a list of non-empty strings' };
	}
	const repoPath = p.repo;
	const presentable: RevisionPresentable[] = [];
	for (const name of p.names as string[]) {
		let id: string;
		let bytes: string;
		try {
			id = endTargetId(repoPath, name);
			bytes = readFileSync(artifactJsonPath(repoPath, id), 'utf8');
		} catch { continue; }
		const kind = ArtifactIds.parse(id)?.kind;
		if (kind === undefined) continue;
		const unit = END_ONLY_UNITS.includes(kind);
		if (!unit && REVISABLE[kind] === undefined) continue;
		let decoded;
		try { decoded = decodeArtifactHead(id, bytes); } catch { continue; }
		const status = decoded.artifact.lifecycle.status;
		if (unit) {
			if (!ENDABLE.includes(status)) continue;
			presentable.push({
				requestedName: name, artifactId: id, headHash: headHashOf(bytes), status,
				description: decoded.artifact.description,
				body: decoded.artifact.payload.body as Readonly<Record<string, unknown>>,
				citations: decoded.artifact.payload.citations,
				endOnly: true,
			});
			continue;
		}
		const drift = driftViewOf({ lifecycle: decoded.artifact.lifecycle });
		// an approved record can be revised; a completed one is listed only when flagged, to be acknowledged
		const ackOnly = status === 'completed' && drift !== undefined;
		if (status !== 'approved' && !ackOnly) continue;
		presentable.push({
			requestedName: name, artifactId: id, headHash: headHashOf(bytes), status,
			description: decoded.artifact.description,
			body: decoded.artifact.payload.body as Readonly<Record<string, unknown>>,
			citations: decoded.artifact.payload.citations,
			...(drift !== undefined ? { drift } : {}),
			...(ackOnly ? { revisable: false as const } : {}),
		});
	}
	return { presentable };
}

function currentHash(repoPath: string, id: string): string {
	try { return headHashOf(readFileSync(artifactJsonPath(repoPath, id), 'utf8')); } catch { return 'absent'; }
}

export async function handleWorkflowRevise(params: unknown, deps: WorkflowReviseDeps = {}): Promise<ReviseRecordResult | ReviseRecordRefusal | RevisePageFailure | { error: string }> {
	const p = (params ?? {}) as { repo?: unknown; artifactPath?: unknown; expectedHeadHash?: unknown; body?: unknown; citations?: unknown; reason?: unknown; actor?: unknown };
	const invalid = (detail: string): ReviseRecordRefusal => ({ error: 'invalid-request', detail });
	if (!nonBlank(p.repo)) return invalid('`repo` is required');
	if (!nonBlank(p.artifactPath)) return invalid('`artifactPath` is required');
	if (!nonBlank(p.reason)) return invalid('a revision needs a non-blank `reason`');
	if (!isObject(p.body)) return { error: 'invalid-body', detail: '`body` must be the record\'s complete new body, an object' };
	if (p.citations !== undefined && !Array.isArray(p.citations)) return { error: 'invalid-body', detail: '`citations` must be an array' };
	if (!nonBlank(p.expectedHeadHash)) {
		return { error: 'confirmation-required', detail: 'call insrc_present first and pass the headHash it returned for this record as `expectedHeadHash`' };
	}
	const repoPath = p.repo;
	const expectedHeadHash = p.expectedHeadHash;
	const body = p.body;
	const reason = p.reason;

	let lifecycle: LifecycleService;
	let actor;
	let id: string;
	let bytes: string;
	let status: Status;
	let meta: Readonly<Record<string, unknown>>;
	let citations: readonly unknown[];
	let unchanged: boolean;
	try {
		actor = approvalActorOf(p.actor);
		lifecycle = (deps.lifecycleFor ?? (r => lifecycleFor(r).service))(repoPath);
		id = endTargetId(repoPath, p.artifactPath);
		const path = artifactJsonPath(repoPath, id);
		if (!existsSync(path)) throw new ArtifactNotFoundError(`no head for ${id} at ${path}`);
		bytes = readFileSync(path, 'utf8');
		const decoded = decodeArtifactHead(id, bytes);
		status = decoded.artifact.lifecycle.status;
		meta = decoded.head.meta;
		citations = Array.isArray(p.citations) ? p.citations : decoded.artifact.payload.citations;
		unchanged = isDeepStrictEqual(body, decoded.artifact.payload.body) && isDeepStrictEqual(citations, decoded.artifact.payload.citations);
	} catch (err) {
		return { error: `workflow.revise: ${(err as Error).name}: ${(err as Error).message}` };
	}

	// Checked first and again under the lock, so a stale call is refused (a record ended after it was presented reads head-changed)
	// before anything else is judged.
	if (headHashOf(bytes) !== expectedHeadHash) {
		return { error: 'head-changed', detail: `${id} changed after it was presented; present it again`, currentHeadHash: headHashOf(bytes) };
	}
	const kind = ArtifactIds.parse(id)?.kind;
	const spec = kind === undefined ? undefined : REVISABLE[kind];
	if (spec === undefined) return { error: 'not-revisable', detail: `${id} is a ${kind ?? 'unknown'} record, which is generated or bookkeeping and is not revised by hand` };
	if (NOT_REVISABLE_STATUSES.includes(status)) return { error: 'not-revisable', detail: `${id} is ${status}; an ended, completed or signoff-held record cannot be revised`, currentStatus: status };
	const seen = await lifecycle.inspect(id);
	if (seen !== undefined && !seen.integrity.ok) {
		return { error: 'integrity', detail: `${id}'s stored hash does not match its content (${seen.integrity.reason}); repair it with insrc_workflow_correct first` };
	}
	if (unchanged) return { error: 'no-change', detail: `the body and citations sent are the same as ${id}'s current content` };
	const problem = bodyProblem(spec, meta, body, citations);
	if (problem !== undefined) return { error: 'invalid-body', detail: `${id}: ${problem}` };

	try {
		const wrote = await lifecycle.updateContent(id, actor, { body, citations }, {
			outcome: { result: 'revised', summary: reason },
			expectedHeadHash,
		});
		if (!wrote) return { error: 'no-change', detail: `the revision of ${id} changed nothing` };
	} catch (err) {
		if (err instanceof LifecycleConflictError && err.reason === 'head-changed-after-stage') {
			return { error: 'head-changed', detail: `${id} changed after it was presented; present it again`, currentHeadHash: currentHash(repoPath, id) };
		}
		if (err instanceof LifecycleConflictError) return { error: 'integrity', detail: `${id}: ${err.message}` };
		if (err instanceof ArtifactNotFoundError) return { error: `workflow.revise: ${err.name}: ${err.message}` };
		throw err;
	}

	const after = decodeArtifactHead(id, readFileSync(artifactJsonPath(repoPath, id), 'utf8'));
	const revision = after.artifact.lifecycle.revision.number;
	const headHash = currentHash(repoPath, id);
	// The head is authoritative: a page that fails to re-render is reported, never undone.
	let page = '(unknown page)';
	try {
		page = spec.mdPath(repoPath, after.head.meta);
		const text = spec.page({ meta: after.head.meta, body: after.artifact.payload.body, citations: after.artifact.payload.citations } as unknown as WorkflowArtifact<Record<string, unknown>>, repoPath);
		(deps.writePage ?? writeAtomic)(page, text);
	} catch (err) {
		log.warn({ id, page, err: (err as Error).message }, 'workflow.revise: the page re-render failed; the head keeps the new draft revision');
		return { error: 'page-render-failed', detail: `${id} was revised (revision ${revision}, draft) but its page ${page} could not be re-rendered: ${(err as Error).message}`, page, artifactId: id, revision, headHash };
	}
	return { artifactId: id, status: 'draft', revision, headHash };
}

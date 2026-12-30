import type { CleanupResult } from './review-history/compatibility.js';
/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Approval / rejection gates for workflow chains.
 *
 * The gate helpers READ from artifact JSONs on disk and refuse
 * downstream work when the upstream artifact isn't approved. This
 * is the trust boundary between workflows — a downstream workflow
 * MUST call the corresponding gate before consuming an upstream
 * artifact.
 *
 * All Epic-scoped reads take the 16-char epicHash. The display slug
 * lives in `meta.epicSlug` and surfaces in error messages via the
 * artifact's own meta.
 */

import { existsSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { dirname } from 'node:path';
import { LOCAL_GIT_TIMEOUT_MS, orFallback, revParse } from './git-calls.js';
import { headHashOf } from './artifact-core/journal.js';
import { basename, isAbsolute, join, relative, resolve } from 'node:path';

import { approvalOverrideReasonOf, approvalStateOf, lifecycleReviewOf } from './artifact-core/approval-view.js';
import { createCompletionEvidence } from './artifact-core/completion-evidence.js';
import { staleAckOf } from './artifact-core/stale-ack.js';
import { getEffectiveHld } from './amendments/effective.js';
import { driftFlagOf, driftReasonOf, driftViewOf, hashedAmendmentsFor, type DriftView } from './amendments/staleness.js';
import { flagApprovedAmendment, listApprovedAmendments, readAmendment } from './amendments/store.js';
import { isDefinitionNote } from './amendments/types.js';
import { flagRecords } from './amendments/drift-targets.js';
import { definitionNoteApprovalRefusal } from './amendments/definition-notes.js';
import { getEffectiveDefinition, storyNotes } from './amendments/effective-definition.js';
import type { DefinitionNoteView, EffectiveDefinition } from './amendments/effective-definition.js';
import { isDesignImpact } from './artifacts/issue.js';
import type { DriftFlagFailure, DriftFlagOutcome } from './amendments/drift-targets.js';
import { renderDefinePageWithNotes } from './record-pages.js';
import { getLogger } from '../shared/logger.js';
import type { DefineArtifact, DefineStory } from './artifacts/define.js';
import type { HldArtifact }    from './artifacts/hld.js';
import { computeHldEffectiveHash, extractHldContextSlice } from './artifacts/lld.js';
import type { HldContextSlice, LldArtifact } from './artifacts/lld.js';
import type { PlanArtifact } from './artifacts/plan.js';
import { decodeArtifactHead, emptyLifecycle } from './artifact-core/decode.js';
import { checkHeadIntegrity, checkIntegrity } from './artifact-core/lifecycle.js';
import type { LifecycleService } from './artifact-core/lifecycle-service.js';
import { ArtifactNotFoundError, IllegalTransitionError, LifecycleConflictError, ReviewRequiredError } from './artifact-core/types.js';
import type { Actor, IntegrityReason, Review } from './artifact-core/types.js';
import { ArtifactIds } from './artifact-ids.js';
import { isSpecBody } from './artifacts/spec.js';
import type { SpecArtifact } from './artifacts/spec.js';
import {
	ARTIFACT_ID_MARKER_RE,
	ARTIFACTS_DIR,
	STUB_DIR,
	artifactJsonPath,
	codeReviewArtifactId,
	defineArtifactId,
	defineArtifactPaths,
	hldArtifactId,
	hldArtifactPaths,
	issueArtifactId,
	issueArtifactPaths,
	lldArtifactId,
	lldArtifactPaths,
	planArtifactId,
	planArtifactPaths,
	specArtifactId,
	specArtifactPaths,
	TESTS_ID_PREFIX,
	RECEIPTS_ID_PREFIX,
	workItemAnchorCreatedAt,
	workItemKindOf,
	writeArtifact,
	writeAtomic,
} from './storage.js';
import type { IssueArtifact } from './artifacts/issue.js';
import { ensureBuildRecordOnCompletion } from './runners/build/completion-record.js';
import { authorizeApproval } from './team/approval-gate.js';
import { TeamGateRefusedError } from './team/gate.js';
import { signoffHoldsCompletion } from './team/signoff.js';
import { checkBuildEpicImpact, EPIC_IMPACT_MISSING_KIND } from './epic-impact-build-check.js';

// ---------------------------------------------------------------------------
// Read + require-approved helpers
// ---------------------------------------------------------------------------

export class ArtifactMissingError extends Error {
	constructor(msg: string) {
		super(msg);
		this.name = 'ArtifactMissingError';
	}
}

export class ArtifactNotApprovedError extends Error {
	constructor(msg: string) {
		super(msg);
		this.name = 'ArtifactNotApprovedError';
	}
}

const log = getLogger('workflow-gates');

/** Thrown when approval is refused because the artifact's post-stage
 *  review verdict is `block` (unresolved HIGH/MED findings) and no
 *  override reason was supplied. Carries the findings summary so callers
 *  can show what to fix. */
export class ReviewBlockedError extends Error {
	constructor(msg: string, readonly summary: string) {
		super(msg);
		this.name = 'ReviewBlockedError';
	}
}

/** Thrown when a definition note (Story e1bfe4a4 s6) is approved but its Define is no longer at the approved content
 *  the note was proposed against. The message begins 'definition-changed:'. Nothing is written. */
export class DefinitionChangedError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'DefinitionChangedError';
	}
}

/** Thrown when approval or rejection is asked for something that is a record
 *  and not an approvable artifact: a Story's test record, or its RECEIPTS
 *  peer. The message begins 'not-approvable:'. */
export class NotApprovableError extends Error {
	constructor(readonly jsonPath: string) {
		super(`${NOT_APPROVABLE_REASON} (${jsonPath})`);
		this.name = 'NotApprovableError';
	}
}

/** The reason a test or receipts record's approval is refused, on every route. */
export const NOT_APPROVABLE_REASON = 'not-approvable: a test or receipts record is not approved or rejected';

/** Whether the json at `jsonPath` is a Story's test record or its RECEIPTS
 *  peer (a security review round's VerificationReceipt record), by id prefix. */
export function isTestRecordJsonPath(jsonPath: string): boolean {
	const name = basename(jsonPath);
	return name.startsWith(TESTS_ID_PREFIX) || name.startsWith(RECEIPTS_ID_PREFIX);
}

/** Thrown when a brainstorm SpecArtifact JSON does not exist at the
 *  hash-addressed path (never persisted / wrong specHash). The spec peer of
 *  `ArtifactMissingError`; kept distinct so the `spec.resolveApproved` IPC can
 *  map it to a `not-found` code (S007/sc4). */
export class SpecArtifactNotFoundError extends Error {
	constructor(msg: string) {
		super(msg);
		this.name = 'SpecArtifactNotFoundError';
	}
}

/** Thrown when a SpecArtifact is resolved as a consumable seed but its
 *  the lifecycle approval is unset/empty — the read-side approval gate (k12). The
 *  spec peer of `ArtifactNotApprovedError`; kept distinct so a consumer (and
 *  the `spec.resolveApproved` IPC's `not-approved` code) can tell the user
 *  approval is still outstanding rather than that the spec is missing
 *  (S007/ac4). */
export class SpecNotApprovedError extends Error {
	constructor(msg: string) {
		super(msg);
		this.name = 'SpecNotApprovedError';
	}
}

/** Read a stored head through the shared decoder (which checks its shape) and return it as the stage's artifact type. */
function readStoredHead<T>(id: string, jsonPath: string): T {
	return decodeArtifactHead(id, readFileSync(jsonPath, 'utf8')).head as unknown as T;
}

/** Read the canonical Define JSON from disk. */
export function readDefineArtifact(repoPath: string, epicHash: string): DefineArtifact {
	const jsonPath = artifactJsonPath(repoPath, defineArtifactId(epicHash));
	if (!existsSync(jsonPath)) {
		// ISSUE-149283b0d0455a43: a work item whose head is an ISSUE (a bugfix)
		// can never have a Define — advising define would be wrong. Name the real
		// situation instead.
		if (existsSync(artifactJsonPath(repoPath, issueArtifactId(epicHash)))) {
			throw new ArtifactMissingError(
				`Define artifact not found at ${jsonPath}. The work item ${epicHash} is ` +
				`an ISSUE-anchored bugfix (ISSUE-${epicHash}.json) — it has no Define or HLD ` +
				`by design; its route runs through the issue stage and a Story LLD.`,
			);
		}
		throw new ArtifactMissingError(
			`Define artifact not found at ${jsonPath}. Run \`insrc_workflow_step\` ` +
			`workflow='define' focus='...' first.`,
		);
	}
	return readStoredHead<DefineArtifact>(defineArtifactId(epicHash), jsonPath);
}

export interface EpicCatalogEntry {
	readonly epicHash: string;
	readonly epicSlug?: string;
	readonly problem:  string;
	readonly approved: boolean;
	readonly stories:  readonly { readonly id: string; readonly title: string }[];
}

/** Enumerate every Epic in the repo with its problem + story list — the
 *  catalog the `scope.assess` step hands the LLM to decide new-vs-extend. */
export function epicCatalog(repoPath: string): EpicCatalogEntry[] {
	const dir = join(repoPath, ARTIFACTS_DIR);
	if (!existsSync(dir)) return [];
	const out: EpicCatalogEntry[] = [];
	for (const name of readdirSync(dir).sort()) {
		const m = /^DEF-([0-9a-f]{16})\.json$/.exec(name);
		if (m === null) continue;
		try {
			const d = JSON.parse(readFileSync(join(dir, name), 'utf8')) as DefineArtifact;
			out.push({
				epicHash: m[1]!,
				...(d.meta.epicSlug !== undefined ? { epicSlug: d.meta.epicSlug } : {}),
				problem:  d.body.problem,
				approved: approvalStateOf(d.meta) === 'approved',
				stories:  d.body.stories.map(s => ({ id: s.id, title: s.title })),
			});
		} catch { /* skip malformed */ }
	}
	return out;
}

/** Next unused Story id (`s1`, `s2`, …) for a Define. */
export function nextStoryId(define: DefineArtifact): string {
	let max = 0;
	for (const s of define.body.stories) {
		const m = /^s(\d+)$/.exec(s.id);
		if (m !== null) max = Math.max(max, Number(m[1]));
	}
	return `s${max + 1}`;
}

/** Append a new Story to an approved Epic's Define (the extend path).
 *  Writes the JSON + re-renders the markdown; PRESERVES the lifecycle approval
 *  (the extend is the sanctioned edit). Throws on a duplicate story id. */
export function appendStoryToDefine(repoPath: string, epicHash: string, story: DefineStory): DefineArtifact {
	const jsonPath = artifactJsonPath(repoPath, defineArtifactId(epicHash));
	if (!existsSync(jsonPath)) throw new ArtifactMissingError(`Define not found at ${jsonPath}`);
	const define = JSON.parse(readFileSync(jsonPath, 'utf8')) as DefineArtifact;
	if (define.body.stories.some(s => s.id === story.id)) {
		throw new Error(`Story '${story.id}' already exists in Epic '${epicHash}'`);
	}
	const next: DefineArtifact = { ...define, body: { ...define.body, stories: [...define.body.stories, story] } };
	// The folder first: a Define with no Epic anchor fails here, before any file is written.
	const mdPath = defineArtifactPaths(repoPath, epicHash, workItemAnchorCreatedAt(next.meta), workItemKindOf(next.meta), next.meta.epicSlug).md;
	// content: the extend path changes body.stories of a Define a signoff may cover.
	const revision = writeArtifact(jsonPath, next, 'content');
	// raw-write: markdown render of the Define just written.
	writeAtomic(mdPath, renderDefinePageWithNotes(repoPath, next));
	return { ...next, meta: { ...next.meta, revision } };
}

/** Same as `readDefineArtifact` but refuses when the artifact is
 *  not approved. Downstream runners (`design.epic` s1) call this. The answer is
 *  the effective definition (Story e1bfe4a4 s6): the stored Define unchanged plus
 *  its approved definition notes, which the readers show beside each item. */
export function requireApprovedEpic(repoPath: string, epicHash: string): EffectiveDefinition {
	const define = readDefineArtifact(repoPath, epicHash);
	const label  = define.meta.epicSlug ?? epicHash;
	if (approvalStateOf(define.meta) === 'rejected') {
		throw new ArtifactNotApprovedError(
			`Epic '${label}' (${epicHash}) was rejected. ` +
			`Re-run define with --reopen first.`,
		);
	}
	if (approvalStateOf(define.meta) !== 'approved') {
		const path = defineArtifactPaths(repoPath, epicHash, workItemAnchorCreatedAt(define.meta), workItemKindOf(define.meta), define.meta.epicSlug).md;
		throw new ArtifactNotApprovedError(
			`Epic '${label}' (${epicHash}) is not approved. ` +
			`Run \`insrc workflow approve ${path}\` before starting design.epic.`,
		);
	}
	return getEffectiveDefinition(repoPath, epicHash, define);
}

/** The work item's head artifact plus which kind answered: `DEF-<hash>.json`
 *  first, then `ISSUE-<hash>.json` — the same order `readEpicDefinitionCore`
 *  (storage.ts) uses. */
export type DefinitionHead =
	| { readonly kind: 'def';   readonly artifact: DefineArtifact }
	| { readonly kind: 'issue'; readonly artifact: IssueArtifact };

/** Read one head file if it is READABLE in the exact `readArtifactCore`
 *  (storage.ts) sense: it parses AND its `meta` carries at least one usable
 *  core field — `createdAt` or `epicSlug` present as strings (even empty) or
 *  `standalone` a boolean — same as `hasUsableField`. A decodable head with an
 *  empty meta yields `{}` there and is NOT readable. Returns the parsed head
 *  or null; never throws. This is the shared first-READABLE-wins primitive
 *  behind {@link definitionHeadJsonPath} and {@link requireApprovedDefinition}. */
function readReadableHead(jsonPath: string): Record<string, unknown> | null {
	try {
		const parsed = JSON.parse(readFileSync(jsonPath, 'utf8')) as {
			meta?: { createdAt?: unknown; epicSlug?: unknown; standalone?: unknown };
		};
		const meta = parsed.meta;
		if (meta === null || typeof meta !== 'object') return null;
		const usable =
			typeof meta.createdAt === 'string' ||
			typeof meta.epicSlug === 'string' ||
			typeof meta.standalone === 'boolean';
		if (!usable) return null;
		return parsed as Record<string, unknown>;
	} catch {
		return null;
	}
}

/** The JSON path of the work item's readable head: the first of
 *  `DEF-<hash>.json`, `ISSUE-<hash>.json` that parses. A corrupt DEF does NOT
 *  win over a valid ISSUE (first-READABLE-wins, matching
 *  `readEpicDefinitionCore` / `readEpicDefinition`). Throws
 *  {@link ArtifactMissingError} naming the ISSUE id when neither parses — the
 *  advice names the issue stage, never define, for a bugfix work item. */
export function definitionHeadJsonPath(repoPath: string, epicHash: string): string {
	for (const id of [defineArtifactId(epicHash), issueArtifactId(epicHash)] as const) {
		const jsonPath = artifactJsonPath(repoPath, id);
		if (readReadableHead(jsonPath) !== null) return jsonPath;
	}
	throw new ArtifactMissingError(
		`No readable definition head for ${epicHash} (neither DEF-${epicHash}.json nor ` +
		`ISSUE-${epicHash}.json parses). Run \`insrc_workflow_step workflow=issue\` first ` +
		`— a bugfix work item is headed by an ISSUE, never a Define.`,
	);
}

/** Read the work item's definition head (DEF then ISSUE, first parseable wins)
 *  without the approval gate. Never throws for a missing/unparseable head —
 *  callers branch on `kind`. */
export function readDefinitionHead(repoPath: string, epicHash: string): DefinitionHead | undefined {
	for (const [kind, id] of [['def', defineArtifactId(epicHash)], ['issue', issueArtifactId(epicHash)]] as const) {
		const jsonPath = artifactJsonPath(repoPath, id);
		const raw = readReadableHead(jsonPath);
		if (raw === null) continue;
		const head = decodeArtifactHead(id, JSON.stringify(raw)).head;
		if (kind === 'def') return { kind, artifact: head as unknown as DefineArtifact };
		return { kind, artifact: head as unknown as IssueArtifact };
	}
	return undefined;
}

/** {@link readDefinitionHead} plus the same approval gate as
 *  {@link requireApprovedEpic}: the readable head must be approved, and the
 *  not-approved error names the head's own md path (Define or Issue). Callers
 *  that need kind-aware tracker behavior use this instead of the DEF-only
 *  `requireApprovedEpic`. */
export function requireApprovedDefinition(repoPath: string, epicHash: string): { readonly kind: 'def' | 'issue'; readonly artifact: DefineArtifact | IssueArtifact; readonly jsonPath: string } {
	const jsonPath = definitionHeadJsonPath(repoPath, epicHash);
	const head = readDefinitionHead(repoPath, epicHash);
	if (head === undefined) {
		throw new ArtifactMissingError(`No readable definition head at ${jsonPath}`);
	}
	const label = (head.artifact.meta as { epicSlug?: string }).epicSlug ?? epicHash;
	const anchor = workItemAnchorCreatedAt(head.artifact.meta);
	const kind_ = workItemKindOf(head.artifact.meta);
	const slug = (head.artifact.meta as { epicSlug?: string }).epicSlug;
	const md = head.kind === 'def'
		? defineArtifactPaths(repoPath, epicHash, anchor, kind_, slug).md
		: issueArtifactPaths(repoPath, epicHash, anchor, kind_, slug).md;
	const state = approvalStateOf(head.artifact.meta);
	if (state === 'rejected') {
		throw new ArtifactNotApprovedError(
			`Work item '${label}' (${epicHash}) was rejected (${md}). ` +
			(head.kind === 'issue' ? `Re-run the issue stage with --reopen first.` : `Re-run define with --reopen first.`),
		);
	}
	if (state !== 'approved') {
		throw new ArtifactNotApprovedError(
			`Work item '${label}' (${epicHash}) is not approved. ` +
			`Run \`insrc workflow approve ${md}\` first.`,
		);
	}
	return { kind: head.kind, artifact: head.artifact, jsonPath };
}

/** Read the canonical HLD JSON from disk. */
export function readHldArtifact(repoPath: string, epicHash: string): HldArtifact {
	const jsonPath = artifactJsonPath(repoPath, hldArtifactId(epicHash));
	if (!existsSync(jsonPath)) {
		throw new ArtifactMissingError(
			`HLD not found at ${jsonPath}. Run design.epic before design.story.`,
		);
	}
	return readStoredHead<HldArtifact>(hldArtifactId(epicHash), jsonPath);
}

/** Same as `readHldArtifact` but refuses when the artifact is not
 *  approved AND returns the EFFECTIVE HLD (base + approved
 *  amendments). Downstream workflows must go through this — they
 *  never see the raw base directly.
 *
 *  Amendments are only applied when the base is approved; a
 *  pending or rejected base short-circuits with
 *  `ArtifactNotApprovedError` as before. */
export function requireApprovedHld(repoPath: string, epicHash: string): HldArtifact {
	const hld   = readHldArtifact(repoPath, epicHash);
	const label = hld.meta.epicSlug ?? epicHash;
	if (approvalStateOf(hld.meta) !== 'approved') {
		const path = hldArtifactPaths(repoPath, epicHash, workItemAnchorCreatedAt(hld.meta), workItemKindOf(hld.meta), hld.meta.epicSlug).md;
		throw new ArtifactNotApprovedError(
			`HLD for Epic '${label}' (${epicHash}) is not approved. ` +
			`Run \`insrc workflow approve ${path}\` before starting design.story.`,
		);
	}
	return getEffectiveHld(repoPath, epicHash, hld);
}

/** Read the BASE HLD (no amendments applied). Used by amendment
 *  approval CLI + the effective-hash calculator + the staleness
 *  scanner. Downstream workflows should call `requireApprovedHld`
 *  instead. */
export function readBaseHld(repoPath: string, epicHash: string): HldArtifact {
	return readHldArtifact(repoPath, epicHash);
}

// ---------------------------------------------------------------------------
// LLD gate (sc3 — the `plan` workflow's upstream gate)
// ---------------------------------------------------------------------------

/** Read the canonical LLD JSON for a Story from disk. */
export function readLldArtifact(repoPath: string, epicHash: string, storyId: string): LldArtifact {
	const jsonPath = artifactJsonPath(repoPath, lldArtifactId(epicHash, storyId));
	if (!existsSync(jsonPath)) {
		throw new ArtifactMissingError(
			`LLD not found at ${jsonPath}. Run design.story for Story '${storyId}' before plan.`,
		);
	}
	return readStoredHead<LldArtifact>(lldArtifactId(epicHash, storyId), jsonPath);
}

/** Same as `readLldArtifact` but refuses when the LLD is unapproved,
 *  rejected, OR stale. Staleness is defined in exactly ONE place:
 *  this reuses `computeHldEffectiveHash` + the same base-runId/approved-
 *  amendment comparison `scanLldStaleness` uses, and honours a
 *  stale acknowledgement (an 'ack-stale' entry of the LLD's log). The `plan` workflow's upstream gate —
 *  the throwing peer of `requireApprovedHld`. */
export function requireApprovedLld(repoPath: string, epicHash: string, storyId: string): LldArtifact {
	const lld   = readLldArtifact(repoPath, epicHash, storyId);
	const label = lld.meta.epicSlug ?? epicHash;
	if (approvalStateOf(lld.meta) === 'rejected') {
		throw new ArtifactNotApprovedError(
			`LLD for Story '${storyId}' of Epic '${label}' (${epicHash}) was rejected. ` +
			`Re-run design.story before plan.`,
		);
	}
	if (approvalStateOf(lld.meta) !== 'approved') {
		const path = lldArtifactPaths(repoPath, epicHash, storyId, workItemAnchorCreatedAt(lld.meta), workItemKindOf(lld.meta), lld.meta.epicSlug).md;
		throw new ArtifactNotApprovedError(
			`LLD for Story '${storyId}' of Epic '${label}' (${epicHash}) is not approved. ` +
			`Run \`insrc workflow approve ${path}\` before starting plan.`,
		);
	}
	// A stored drift flag (Story e1bfe4a4 s3), on an Epic or a standalone LLD: stale until the LLD is updated or the flag acknowledged.
	const drift = driftFlagOf(lld.meta);
	if (drift !== undefined) {
		throw new ArtifactNotApprovedError(
			`LLD for Story '${storyId}' of Epic '${label}' (${epicHash}) is stale (${driftReasonOf(drift)}): ` +
			`a later approved change altered what it designs against. Update it with insrc_workflow_revise, ` +
			`or acknowledge the drift with insrc_workflow_ack_drift and a reason, before plan.`,
		);
	}
	// Standalone LLDs (triage-routed non-Epic features) have no parent HLD, so
	// there is nothing to be stale against — skip the HLD-staleness check.
	if (lld.meta.standalone === true) {
		return lld;
	}
	// Staleness — recompute the current effective HLD hash the same way
	// `scanLldStaleness` does, and compare to the LLD's stored value.
	if (staleAckOf(repoPath, lldArtifactId(epicHash, storyId)) === undefined) {
		const baseHld = readBaseHld(repoPath, epicHash);
		const amendmentIds = hashedAmendmentsFor(listApprovedAmendments(repoPath, epicHash), lld.meta.hldAmendmentsApplied).map(a => a.id);
		const currentEffective = computeHldEffectiveHash(baseHld.meta.runId, amendmentIds);
		if (lld.meta.hldEffectiveHash !== currentEffective) {
			const reason = lld.meta.hldBaseRunId !== baseHld.meta.runId ? 'hld-rerun' : 'hld-amended';
			const path = lldArtifactPaths(repoPath, epicHash, storyId, workItemAnchorCreatedAt(lld.meta), workItemKindOf(lld.meta), lld.meta.epicSlug).md;
			throw new ArtifactNotApprovedError(
				`LLD for Story '${storyId}' of Epic '${label}' (${epicHash}) is stale (${reason}): ` +
				`its HLD effective state changed after approval. Re-run design.story against the current HLD, ` +
				`or ack-stale \`${path}\` before plan.`,
			);
		}
	}
	return lld;
}

/** The in-memory read-model the `plan` workflow's `context.assemble`
 *  step consumes: the approved+non-stale LLD, the Story's HLD context
 *  slice, and the Story's define dependency edges. Not persisted. */
export interface PlanUpstream {
	readonly lld:            LldArtifact;
	/** The HLD context slice for cross-cutting grounding, or `null` for a
	 *  standalone (no-HLD) story — the HLD read is skipped in that case. */
	readonly hldSlice:       HldContextSlice | null;
	readonly storyDependsOn: readonly string[];
	/** Approved definition notes bearing on this Story (its criteria and local constraints, and the global
	 *  constraints), Story e1bfe4a4 s6. Absent when there are none, so a Story with no notes reads as before. */
	readonly definitionNotes?: readonly DefinitionNoteView[];
}

/** The approved definition notes bearing on one Story (Story e1bfe4a4 s6), for build's implement prompt, read from the
 *  approved Define. Empty when the work item has no approved Define (a standalone or ISSUE-anchored build) or no notes.
 *  A stale LLD or HLD does not hide them. */
export function storyDefinitionNotes(repoPath: string, epicHash: string, storyId: string): readonly DefinitionNoteView[] {
	// read from the Define itself, not through the plan upstream: a stale LLD or HLD (which the build admission does not
	// re-check) must not make an admitted build lose the approved notes. Only a work item with no approved Define (a
	// standalone or ISSUE-anchored build) has none; any other read failure is raised, never turned into "no notes".
	let define: EffectiveDefinition;
	try { define = requireApprovedEpic(repoPath, epicHash); }
	catch (err) {
		if (err instanceof ArtifactMissingError || err instanceof ArtifactNotApprovedError) return [];
		throw err;
	}
	return storyNotes(define, storyId);
}

/** Compose the plan's upstream inputs: `requireApprovedLld` (gates the
 *  LLD) + `requireApprovedHld` (for the HLD slice) + the Story's define
 *  `dependsOn`. Every input is sourced from the same approved
 *  DEF-/HLD-/LLD- artifacts the other gates read — no new data source.
 *  Throws (via the gates) when any upstream artifact is unusable. */
export function readPlanUpstream(repoPath: string, epicHash: string, storyId: string): PlanUpstream {
	const lld = requireApprovedLld(repoPath, epicHash, storyId);
	// Scope-aware upstream: the required documentation graph is dynamic, not
	// hardcoded to an HLD start point. A standalone (triage-routed) story has an
	// approved LLD but NO HLD/epic — skip those reads (mirroring the
	// `requireApprovedLld` standalone branch) and ground on the LLD alone.
	// Epic-scoped stories keep the full HLD + epic hard gate unchanged.
	if (lld.meta.standalone === true) {
		return { lld, hldSlice: null, storyDependsOn: [] };
	}
	const hld = requireApprovedHld(repoPath, epicHash);
	const hldSlice = extractHldContextSlice(hld, storyId);
	const define = requireApprovedEpic(repoPath, epicHash);
	const story = define.body.stories.find(s => s.id === storyId);
	const storyDependsOn = story?.dependsOn ?? [];
	const notes = storyNotes(define, storyId);
	return { lld, hldSlice, storyDependsOn, ...(notes.length > 0 ? { definitionNotes: notes } : {}) };
}

// ---------------------------------------------------------------------------
// Build gate (the `build` workflow's upstream gate)
// ---------------------------------------------------------------------------

/** Read the canonical Plan JSON for a Story from disk. */
export function readPlanArtifact(repoPath: string, epicHash: string, storyId: string): PlanArtifact {
	const jsonPath = artifactJsonPath(repoPath, planArtifactId(epicHash, storyId));
	if (!existsSync(jsonPath)) {
		throw new ArtifactMissingError(
			`Plan not found at ${jsonPath}. Run \`plan\` for Story '${storyId}' before build.`,
		);
	}
	return readStoredHead<PlanArtifact>(planArtifactId(epicHash, storyId), jsonPath);
}

/** Same as `readPlanArtifact` but refuses when the plan is unapproved or
 *  rejected — the `build` workflow's upstream gate, the throwing peer of
 *  `requireApprovedLld`. The approved plan is `build`'s authorization
 *  boundary: its Tasks (and the test commands they carry) come verbatim
 *  from an approved plan.
 *
 *  TODO(s2): the FULL admission gate — plan freshness vs its upstream LLD
 *  (an amended/re-run LLD makes the plan stale) — is Story s2's job. s1
 *  gates on approval only. */
export function requireApprovedPlan(repoPath: string, epicHash: string, storyId: string): PlanArtifact {
	const plan  = readPlanArtifact(repoPath, epicHash, storyId);
	const label = plan.meta.epicSlug ?? epicHash;
	if (approvalStateOf(plan.meta) === 'rejected') {
		throw new ArtifactNotApprovedError(
			`Plan for Story '${storyId}' of Epic '${label}' (${epicHash}) was rejected. ` +
			`Re-run plan before build.`,
		);
	}
	if (approvalStateOf(plan.meta) !== 'approved') {
		const path = planArtifactPaths(repoPath, epicHash, storyId, workItemAnchorCreatedAt(plan.meta), workItemKindOf(plan.meta), plan.meta.epicSlug).md;
		throw new ArtifactNotApprovedError(
			`Plan for Story '${storyId}' of Epic '${label}' (${epicHash}) is not approved. ` +
			`Run \`insrc workflow approve ${path}\` before starting build.`,
		);
	}
	return plan;
}

/** Read the canonical brainstorm SpecArtifact JSON from disk (approved or
 *  not). The spec peer of `readDefineArtifact` / `readPlanArtifact`; a spec is
 *  NOT Epic-scoped, so it is keyed by its own 16-hex `specHash` (S006/sc1).
 *  Throws `SpecArtifactNotFoundError` when the JSON is absent and a plain
 *  `Error` when the JSON parses but its body fails the `isSpecBody` guard
 *  (corrupt / incompatible record). */
export function readSpecArtifact(repoPath: string, specHash: string): SpecArtifact {
	const jsonPath = artifactJsonPath(repoPath, specArtifactId(specHash));
	if (!existsSync(jsonPath)) {
		throw new SpecArtifactNotFoundError(
			`Spec ${specArtifactId(specHash)} not found at ${jsonPath}. ` +
			`Run the \`brainstorm\` stage to produce it before consuming it as a focus.`,
		);
	}
	const artifact = JSON.parse(readFileSync(jsonPath, 'utf8')) as SpecArtifact;
	if (!isSpecBody((artifact as { body?: unknown }).body)) {
		throw new Error(
			`Spec ${specArtifactId(specHash)} at ${jsonPath} is malformed — its body ` +
			`does not match the SpecArtifact shape. Re-run the \`brainstorm\` stage.`,
		);
	}
	return artifact;
}

/** Same as `readSpecArtifact` but refuses when the spec is unapproved — the
 *  read-side of sc4, the throwing peer of `requireApprovedPlan`. A downstream
 *  stage (`define` / standalone `design.story`) resolves an approved spec as
 *  its focus ONLY through this gate, so an unapproved spec is never consumed
 *  (k12). Throws `SpecNotApprovedError` (naming the SPEC id, stating approval
 *  is outstanding) when the lifecycle approval is unset/empty, so the caller can
 *  relay that to the user (ac4). */
export function requireApprovedSpec(repoPath: string, specHash: string): SpecArtifact {
	const spec = readSpecArtifact(repoPath, specHash);
	if (approvalStateOf(spec.meta) !== 'approved') {
		const path = specArtifactPaths(repoPath, specHash, workItemAnchorCreatedAt(spec.meta), 'standalone', spec.meta.epicSlug).md;
		throw new SpecNotApprovedError(
			`Spec ${specArtifactId(specHash)} is not approved — its approval is still outstanding. ` +
			`Review it and run \`insrc workflow approve ${path}\` before a stage consumes it.`,
		);
	}
	return spec;
}

/** The structured result the `spec.resolveApproved` IPC returns: either the
 *  approved spec, or an error carrying a stable `code` the consumer branches
 *  on (S007/sc4). */
export type SpecResolveResult =
	| { readonly spec: SpecArtifact }
	| { readonly error: string; readonly code: 'not-approved' | 'not-found' };

/** Pure resolver for the `spec.resolveApproved` IPC: wraps `requireApprovedSpec`
 *  and maps its throws to a structured `{ error, code }` — `SpecNotApprovedError`
 *  → `not-approved` (ac4), `SpecArtifactNotFoundError` → `not-found`. Any other
 *  error (e.g. a malformed body) propagates so it surfaces as a genuine fault
 *  rather than a resolvable "spec state". Kept as a standalone pure function so
 *  the mapping is unit-testable without standing up a daemon socket. */
export function resolveApprovedSpec(repoPath: string, specHash: string): SpecResolveResult {
	try {
		return { spec: requireApprovedSpec(repoPath, specHash) };
	} catch (err) {
		if (err instanceof SpecNotApprovedError)     return { error: err.message, code: 'not-approved' };
		if (err instanceof SpecArtifactNotFoundError) return { error: err.message, code: 'not-found' };
		throw err;
	}
}

/** The in-memory read-model the `build` workflow's `context.assemble`
 *  step consumes: the approved plan of ordered Tasks. Not persisted.
 *  TODO(s3): widen to carry the per-Task sequencing context the real
 *  implement loop needs. */
export interface BuildUpstream {
	readonly plan: PlanArtifact;
}

/** Compose the build's upstream inputs: `requireApprovedPlan` gates the
 *  plan. Throws (via the gate) when the plan is unusable. */
export function readBuildUpstream(repoPath: string, epicHash: string, storyId: string): BuildUpstream {
	return { plan: requireApprovedPlan(repoPath, epicHash, storyId) };
}

// ---------------------------------------------------------------------------
// Stale-ack helper
// ---------------------------------------------------------------------------

/**
 * Acknowledge that an LLD is stale against its HLD, with a reason. The lifecycle marks the artifact stale against the HLD first when
 * it is not marked yet, then takes the acknowledgement; the change log keeps the time and the reason, which the plan gate and the
 * staleness scan read.
 */
export async function ackStaleArtifact(jsonPath: string, reason: string, opts: DecisionOptions): Promise<{ readonly path: string; readonly ackedAt: string; readonly reason: string }> {
	if (!existsSync(jsonPath)) {
		throw new ArtifactMissingError(`No artifact at ${jsonPath}`);
	}
	if (typeof reason !== 'string' || reason.trim().length === 0) throw new Error(`ack-stale reason is required`);
	const artifact = JSON.parse(readFileSync(jsonPath, 'utf8')) as { meta?: { epicHash?: string } };
	if (typeof artifact.meta !== 'object' || artifact.meta === null) {
		throw new Error(`Artifact at ${jsonPath} has no meta`);
	}
	const { lifecycle } = opts;
	const id = artifactIdOf(jsonPath);
	const actor = opts.actor ?? GATE_ACTOR;
	const seen = await lifecycle.inspect(id);
	if (seen !== undefined && seen.lifecycle.stale === undefined) {
		const hldId = typeof artifact.meta.epicHash === 'string' ? hldArtifactId(artifact.meta.epicHash) : undefined;
		if (hldId === undefined) throw new IllegalTransitionError(`${id} names no HLD it could be stale against`);
		const hld = await lifecycle.inspect(hldId);
		await lifecycle.apply(id, 'mark-stale', actor, { upstream: { upstream: { entityId: hldId, type: 'HLD', relation: 'derived-from' }, upstreamRevision: hld?.lifecycle.revision.number ?? 0 } });
	}
	const done = await lifecycle.apply(id, 'ack-stale', actor, { reason });
	return { path: jsonPath, ackedAt: done.entry.timestamp, reason };
}

// ---------------------------------------------------------------------------
// Approve / reject helpers (mutate artifact meta)
// ---------------------------------------------------------------------------

export interface ApprovalResult {
	readonly workflow:  string;
	readonly path:      string;
	readonly approvedAt: string;
	readonly cleanup?: CleanupResult | undefined;
	/** The records this approval flagged as drifted (Story e1bfe4a4 s3); the check-in commits them with the approval. */
	readonly driftFlagged?: readonly string[] | undefined;
	/** Drift flags that could not be written; the approval stands. */
	readonly driftFlagFailures?: readonly DriftFlagFailure[] | undefined;
	/** A definition note's approval (Story e1bfe4a4 s6) re-renders the Define page with its notes; why that write failed.
	 *  The note's approval stands. */
	readonly definitionPageFailure?: string | undefined;
}

/**
 * The artifact `meta` the approval gate reads and writes. Exported so a reader of
 * {@link ApprovableArtifactMeta.rangeBase} shares THIS declaration rather than
 * casting at its own read site.
 */
export interface ApprovableArtifactMeta {
	readonly workflow?:   string | undefined;
	/** `true` on a standalone (bugfix / Small) artifact, absent on an epic-route one. */
	readonly standalone?: boolean | undefined;
	/**
	 * FULL 40-hex sha of HEAD when this artifact was approved — the start of the
	 * Story's committed range. Stamped only on the artifacts a build treats as its
	 * upstream (see {@link stampsRangeBase}), so a later phase can derive what the
	 * Story changed without depending on anyone having committed the artifact.
	 * ABSENT when HEAD could not be read; never an empty string.
	 */
	readonly rangeBase?:  string | undefined;
	readonly lifecycle?:  unknown;
}

/** The meta field the approval stamps with the Story's range base. The one stamp the approval still writes into a head. */
const RANGE_BASE_KEY = 'rangeBase';

/**
 * Whether approving THIS artifact should stamp a range base.
 *
 * The approval site is generic across every artifact kind, so an ungated stamp
 * would write a base onto DEF / HLD / AMD / BUILD records that no build will ever
 * read. Only a build's genuine upstream is stamped: the `plan` for a planned
 * Story, or a STANDALONE `design.story` LLD, which is the only upstream the
 * no-plan (bugfix / Small) route has.
 */
function stampsRangeBase(meta: ApprovableArtifactMeta): boolean {
	if (meta.workflow === 'plan') return true;
	return meta.workflow === 'design.story' && meta.standalone === true;
}

/**
 * HEAD as a FULL 40-hex sha, or `undefined` when it cannot be read.
 *
 * Reads HEAD through the git tools (the approval path awaits it). Deliberately
 * NOT the git builtins' `--short` form: an abbreviated sha in a PERSISTED range base can
 * collide as history grows — a base that silently resolves to the wrong commit is
 * the exact class of defect this stamp exists to remove. The 40-hex check means a
 * short sha could never be stored even if the command changed under us.
 */
export async function headFullSha(cwd: string): Promise<string | undefined> {
	// not a git repo, no commits yet or git unavailable: absent (a denied git call is thrown)
	const out = (await orFallback(revParse(cwd, 'HEAD', {}, { timeoutMs: LOCAL_GIT_TIMEOUT_MS }), undefined))?.trim();
	return out !== undefined && /^[0-9a-f]{40}$/.test(out) ? out : undefined;
}

/** What the approval needs besides the path: the repository's lifecycle service, who approves, and an override reason. */
export interface ApproveOptions {
	readonly afterBuildApproval?: ((repo: string, hash: string, story: string) => Promise<CleanupResult>) | undefined;
	readonly overrideReview?: string | undefined;
	/** For a single ISSUE: approve it but hold its bugfix chain until a confirmed resume (lifecycle.approval.deferral). */
	readonly defer?:          string | undefined;
	readonly lifecycle:       LifecycleService;
	/** The actor the service records; the approval gate itself when absent. */
	readonly actor?:          Actor | undefined;
}

/**
 * Approve an artifact through the lifecycle. The head is checked against its change log first, the team gate and the review rules
 * are applied, and only then does the service take the head from draft to approved (an artifact already approved or beyond stays
 * as it is). The only thing written into the head besides the lifecycle is the Story's range base. Works generically for any
 * workflow: the artifact's JSON path is passed in verbatim.
 */
export async function approveArtifactByJsonPath(jsonPath: string, opts: ApproveOptions): Promise<ApprovalResult> {
	// A test record is a record, not an approvable artifact. Refused HERE because
	// this is the function every approval goes through, the TUI's included.
	if (isTestRecordJsonPath(jsonPath)) throw new NotApprovableError(jsonPath);
	if (!existsSync(jsonPath)) {
		throw new ArtifactMissingError(`No artifact at ${jsonPath}`);
	}
	const raw = readFileSync(jsonPath, 'utf8');
	const artifact = JSON.parse(raw) as { meta?: ApprovableArtifactMeta };
	if (typeof artifact.meta !== 'object' || artifact.meta === null) {
		throw new Error(`Artifact at ${jsonPath} has no meta`);
	}
	const { lifecycle } = opts;
	const id = artifactIdOf(jsonPath);
	const actor = opts.actor ?? GATE_ACTOR;
	// A head that is out of step with its change log, or whose stored hash no longer matches its content, is not approved: a person has to resolve it first.
	const seen = await lifecycle.inspect(id, { adoptable: true });
	if (seen !== undefined && !seen.integrity.ok) throw new LifecycleConflictError(id, seen.integrity.reason);
	// Team gate: in a team repo a stage held by someone else is not approved here. Refused before any
	// review check or approval; a repo with no policy is untouched.
	const teamRefusal = await authorizeApproval(jsonPath);
	if (teamRefusal !== undefined) throw new TeamGateRefusedError(teamRefusal.outcome, teamRefusal.subject);

	// Automated review is unavailable; historical verdicts do not gate human approval.
	const override = opts.overrideReview;
	const overridden = override !== undefined && override.trim().length > 0;

	// The range base is read HERE, at approval, so it cannot depend on whether
	// anyone later remembered to commit the artifact. Absent when HEAD is
	// unreadable — the approval still completes; a build with no resolvable base
	// reports an empty change set rather than a wrong one.
	//
	// WRITE-ONCE (CR-3): an existing base is never recomputed. Re-approval is an
	// anticipated path, and "HEAD at approval time" on a SECOND approval means HEAD after the Story's
	// work has already landed. Re-stamping then moved the base forward onto the
	// Story's own commits and `base..HEAD` collapsed to empty, silently discarding
	// the change set. The first stamp is the one that means anything, so it wins.
	const priorBase = artifact.meta.rangeBase;
	const rangeBase = priorBase !== undefined && priorBase.length > 0
		? priorBase
		: stampsRangeBase(artifact.meta) ? (await headFullSha(dirname(jsonPath))) : undefined;

	let approvedAt: string;
	let driftOf: Pick<ApprovalResult, 'driftFlagged' | 'driftFlagFailures'> = {};
	const isNote = isDefinitionNoteAt(jsonPath, id);
	const defer = opts.defer;
	if (defer !== undefined && seen !== undefined && seen.status !== 'draft') {
		throw new IllegalTransitionError(`${id} cannot be approved and deferred from ${seen.status}`);
	}
	if (seen !== undefined && APPROVED_OR_BEYOND.includes(seen.status)) {
		// A later override of a standing BUILD approval is recorded on that approval, so it outlives this request.
		if (overridden && override.trim().length > 0 && ArtifactIds.parse(id)?.kind === 'BUILD' && seen.lifecycle.approval?.override?.reason !== override) {
			await lifecycle.apply(id, 'record-override', actor, { override: { reason: override } });
		}
		approvedAt = seen.lifecycle.approval?.at ?? new Date().toISOString();   // approved already: it stays as it is
	} else {
		if (seen !== undefined && seen.status !== 'draft') throw new IllegalTransitionError(`${id} cannot be approved from ${seen.status}`);
		// a definition note is approved only against the very Define revision it was proposed for (Story e1bfe4a4 s6)
		if (isNote) {
			const record = readAmendment(repoOfHead(jsonPath), id);
			const refusal = isDefinitionNote(record.amendment) ? definitionNoteApprovalRefusal(repoOfHead(jsonPath), { ...record, amendment: record.amendment }) : undefined;
			if (refusal !== undefined) throw new DefinitionChangedError(refusal);
		}
		// an override the caller gave is recorded on the approval, whether or not this artifact needed it
		// a definition note (Story e1bfe4a4 s6) changes no HLD: it is approved without drift targeting and flags nothing
		const isAmendment = ArtifactIds.parse(id)?.kind === 'AMD' && !isNote;
		const done = await lifecycle.apply(id, 'approve', actor, {
			...(overridden ? { override: { reason: override as string } } : {}),
			...(defer !== undefined ? { defer: { reason: defer } } : {}),
			...(isAmendment ? { driftTargeted: true } : {}),
		}, { overrideReview: overridden ? override : undefined });
		approvedAt = done.lifecycle.approval?.at ?? new Date().toISOString();
		if (isAmendment) {
			const repoPath = dirname(dirname(dirname(jsonPath)));   // <repo>/.insrc/artifacts/<id>.json
			let drift: DriftFlagOutcome;
			try { drift = await flagApprovedAmendment(repoPath, readAmendment(repoPath, id), lifecycle, actor); }
			catch (err) {
				// an amendment head the reader does not understand: nothing is flagged, and the approval stands
				drift = { flagged: [], failures: [{ artifactId: id, causedBy: id, reason: err instanceof Error ? err.message : String(err) }] };
			}
			driftOf = { ...(drift.flagged.length > 0 ? { driftFlagged: drift.flagged } : {}), ...(drift.failures.length > 0 ? { driftFlagFailures: drift.failures } : {}) };
		} else if (ArtifactIds.parse(id)?.kind === 'BUILD') {
			// Story e1bfe4a4 s3: the design records the build deviated from are flagged, naming the BUILD; failures never undo the approval
			const deviations = (artifact as { body?: { designDeviations?: unknown } }).body?.designDeviations;
			const entries = (Array.isArray(deviations) ? deviations : [])
				.filter((d): d is { artifactId: string; change?: unknown } => typeof (d as { artifactId?: unknown } | null)?.artifactId === 'string');
			const flagged: string[] = [];
			const failures: DriftFlagFailure[] = [];
			if (entries.length > 0) {
				// each record's flag quotes what the build changed in it
				const quotes = new Map(entries.map(d => [d.artifactId, typeof d.change === 'string' ? d.change : undefined]));
				const drift = await flagRecords(lifecycle, entries.map(d => d.artifactId), { entityId: id, type: 'BUILD', relation: 'deviated-by' }, done.lifecycle.revision.number, actor, quotes);
				flagged.push(...drift.flagged); failures.push(...drift.failures);
			}
			// the BUILD of a bugfix: the design records its ISSUE says the fix changes are flagged, naming the ISSUE
			const issue = await flagIssueDesignImpact(dirname(dirname(dirname(jsonPath))), ArtifactIds.parse(id)!.epicHash, lifecycle, actor);
			flagged.push(...issue.flagged); failures.push(...issue.failures);
			driftOf = { ...(flagged.length > 0 ? { driftFlagged: flagged } : {}), ...(failures.length > 0 ? { driftFlagFailures: failures } : {}) };
		}
	}
	// an approved definition note is shown on the Define page: re-render it (also on a retried approval); a failed write is
	// reported and the approval stands
	const pageOf: Pick<ApprovalResult, 'definitionPageFailure'> = isNote ? rerenderDefinePage(jsonPath, id) : {};
	if (rangeBase !== undefined && priorBase !== rangeBase) {
		// raw patch of the one field: the lifecycle has taken the head to approved, and a meta-only write moves no revision
		const current = JSON.parse(readFileSync(jsonPath, 'utf8')) as { meta: Record<string, unknown> };
		writeArtifact(jsonPath, { ...current, meta: { ...current.meta, [RANGE_BASE_KEY]: rangeBase } }, 'meta-only');
	}
	return { workflow: artifact.meta.workflow ?? 'unknown', path: jsonPath, approvedAt, ...driftOf, ...pageOf };
}

/** The repository of an artifact head at `<repo>/.insrc/artifacts/<id>.json`. */
const repoOfHead = (jsonPath: string): string => dirname(dirname(dirname(jsonPath)));

/** Whether the AMD head at `jsonPath` is a definition note (Story e1bfe4a4 s6); false for any other head or an unreadable one. */
function isDefinitionNoteAt(jsonPath: string, id: string): boolean {
	if (ArtifactIds.parse(id)?.kind !== 'AMD') return false;
	try { return isDefinitionNote(readAmendment(repoOfHead(jsonPath), id).amendment); } catch { return false; }
}

/** Re-render the Define page of a definition note's Epic with its approved notes; why it failed, or nothing. */
function rerenderDefinePage(jsonPath: string, id: string): Pick<ApprovalResult, 'definitionPageFailure'> {
	const repoPath = repoOfHead(jsonPath);
	try {
		const epicHash = ArtifactIds.parse(id)!.epicHash;
		const define = readDefineArtifact(repoPath, epicHash);
		const md = defineArtifactPaths(repoPath, epicHash, workItemAnchorCreatedAt(define.meta), workItemKindOf(define.meta), define.meta.epicSlug).md;
		// raw-write: markdown render of the Define, whose notes changed with this approval
		writeAtomic(md, renderDefinePageWithNotes(repoPath, define));
		return {};
	} catch (err) {
		const reason = err instanceof Error ? err.message : String(err);
		log.warn({ id, err: reason }, 'definition note approved; the Define page could not be re-rendered');
		return { definitionPageFailure: `the Define page could not be re-rendered: ${reason}` };
	}
}

function readJsonOrUndefined(path: string): unknown {
	try {
		return JSON.parse(readFileSync(path, 'utf8')) as unknown;
	} catch {
		return undefined;
	}
}

/** Raised when a batch approve targets an epic that has zero still-pending
 *  artifacts to sweep (all already approved, or the epic produced none) —
 *  distinct from a batch where pending artifacts exist but are all review-
 *  blocked (that returns approved=[] / skipped=[all], not this error). */
export class NoPendingArtifactsError extends Error {
	constructor(msg: string) { super(msg); this.name = 'NoPendingArtifactsError'; }
}

/** Request to approve a SINGLE artifact (by md/json path) or a BATCH (every
 *  still-pending DEF/HLD/LLD/PLAN artifact under an epic). Exactly one of
 *  artifactPath | epicHash. `repoPath` locates the epic's `.insrc/artifacts`
 *  dir for the batch path. */
export interface WorkflowApproveRequest {
	readonly afterBuildApproval?: ApproveOptions['afterBuildApproval'];
	readonly repoPath:       string;
	readonly artifactPath?:  string;
	readonly epicHash?:      string;
	readonly overrideReview?: string;
	/** A defer reason for a single ISSUE `artifactPath` (the daemon handler refuses it otherwise). */
	readonly defer?:         string | undefined;
	/** Name the cause of a review block or a team refusal on each skipped entry (`kind`); absent, the entries are exactly as before. */
	readonly skipKinds?:     boolean | undefined;
	/**
	 * The lifecycle service. The full integrity check (the head against the change log) runs through it before a BUILD record is
	 * touched or anything is approved, the approval is applied through it, the log is kept in step with the BUILD record hook, and a
	 * BUILD approval completes the Story (and then the Epic) once its roll-up is true.
	 */
	readonly lifecycle:      LifecycleService;
	/** The actor the service records; the approval gate itself when absent. */
	readonly actor?:         Actor | undefined;
}

/** The code-review gate outcome for a single story-scoped artifact, projected
 *  from {@link CodeReviewGateResult} for the controller to PRESENT alongside the
 *  approval act. A SEPARATE surfacing from the lifecycle review — it reflects the CODE
 *  review's `body.verdict`, never the design-artifact review. The `overrideReason`
 *  / `at` arm carries the OVERRIDE audit on `status === 'overridden'` so the
 *  presented outcome records a bypass, not only the stamped `approvedAt`. */
export interface CodeReviewApprovalOutcome {
	readonly path:    string;
	readonly storyId: string;
	readonly status:  'no-review' | 'pass' | 'warn' | 'blocked' | 'overridden';
	readonly message?: string;
	readonly counts?:  { readonly high: number; readonly med: number; readonly low: number };
	readonly overrideReason?: string;
	readonly at?:     string;
}

/** A post-approval seam outcome, recorded when a COMPLETED artifact triggered a
 *  follow-on side effect (e.g. the bugfix chain advancing past an approved issue,
 *  or the bugfix tracker closing at BUILD completion). Additive + optional on the
 *  result — an approval that fires no seam simply omits `followOn`. `ok:false`
 *  surfaces a seam that threw WITHOUT failing the approval (the approvedAt stamp
 *  stands; the failure is reported, not swallowed). See `advanceApprovedBugfixes`
 *  (src/workflow/bugfix/mount.ts) — the daemon `workflow.approve` handler runs the
 *  seam AFTER this function returns and attaches the outcomes here. */
export interface FollowOnOutcome {
	/** `tracker-push`, `artifact-commit`, `document-attach` and `attach-commit` are the steps of the approve pipeline after the Task reconciliation (Story s10). */
	readonly kind:        'bugfix-advance' | 'bugfix-deferred' | 'bugfix-complete' | 'tracker-attach' | 'tasks-sync' | 'tracker-push' | 'artifact-commit' | 'document-attach' | 'attach-commit' | 'story-completion';
	readonly artifactPath: string;
	readonly ok:          boolean;
	readonly note?:       string;
	/** For `tracker-attach`: the links posted, the links already recorded, and each file refused with its reason. For `document-attach`: that, or the error or reason nothing was attempted. */
	/** For `tasks-sync`: the Task ids the plan approval created, changed, withdrew and added. */
	readonly tasks?:      { readonly created: readonly string[]; readonly changed: readonly string[]; readonly withdrawn: readonly string[]; readonly added: readonly string[] };
	readonly attach?:     { readonly attached: readonly string[]; readonly reconciled: readonly string[]; readonly skipped: readonly string[]; readonly failed: readonly { readonly target: string; readonly reason: string }[] } | { readonly error: string } | { readonly skipped: string };
	/** For `tasks-sync`: the whole result of the reconciliation (the close failures and an error included). */
	readonly taskSync?:   unknown;
	/** For `tracker-push`: what publishing the approved document to the tracker did. */
	readonly tracker?:    unknown;
	/** For `artifact-commit` and `attach-commit`: the result of the commit and push. */
	readonly commit?:     { readonly committed: boolean; readonly pushed: boolean; readonly reason?: string };
	/** For `story-completion`: the units completed by this approval. */
	readonly completed?:  readonly string[];
	/** For a step stopped by a denied tool call: which tool and why. */
	readonly denied?:     { readonly toolId: string; readonly reason: string };
}

/** Non-lossy result: approved artifacts + review-blocked ones (kept distinct
 *  so a batch never silently drops a blocked artifact). `codeReview[]` is the
 *  additive code-review gate surfacing (one entry per story-scoped artifact the
 *  gate ran on) — `approved`/`skipped` shapes are unchanged. `followOn` is the
 *  additive post-approval-seam surfacing (attached by the daemon handler, not by
 *  approveWorkflowTarget itself, which stays synchronous); absent when no seam
 *  fired, so every existing caller is byte-for-byte unchanged. */
export interface WorkflowApproveResult {
	readonly approved: readonly { readonly path: string; readonly result: ApprovalResult }[];
	/** `kind` says why an approval was withheld when the cause has a name the terminal prints in its own words (Story s10). */
	readonly skipped:  readonly { readonly path: string; readonly reason: string; readonly kind?: 'review-blocked' | 'team-refused' | 'epic-impact-missing' }[];
	readonly codeReview: readonly CodeReviewApprovalOutcome[];
	readonly followOn?: readonly FollowOnOutcome[];
	/** Drift flags an approval could not write (Story e1bfe4a4 s3); each approval stands. Absent when there were none. */
	readonly driftFlagFailures?: readonly DriftFlagFailure[];
}

// ---------------------------------------------------------------------------
// workflow.correct -- the governed, approval-gated repair of a hash-mismatched
// artifact (s1: "Add a governed, approval-gated correction action for
// lifecycle-managed artifacts").
// ---------------------------------------------------------------------------

export interface WorkflowCorrectRequest {
	readonly repoPath:     string;
	readonly artifactPath: string;
	/** The human's own stated reason for the correction; recorded verbatim as the ChangeLogEntry's outcome.summary. */
	readonly note?:        string | undefined;
	/** The actor the service records; the approval gate itself when absent (same default every other lifecycle action here uses). */
	readonly actor?:       Actor | undefined;
	readonly lifecycle:    LifecycleService;
	/**
	 * The raw file hash (journal.ts's headHashOf) of the EXACT content the caller previewed before asking
	 * the user to approve this correction (hashMismatchedArtifact's own `headHash`, from the same
	 * insrc_present/workflow.correctionPresentable call that made the artifact presentable). REQUIRED, not
	 * optional: this call refuses outright if the artifact no longer hashes to it -- closing the window
	 * from preview-time all the way to this call, not just this call's own internal read-to-write window
	 * (code review round 4 finding 3). Code review round 8 finding 1: an OPTIONAL digest meant nothing
	 * actually forced a caller to bind the write to a real preview at all -- a call that omitted it was
	 * silently protected only by this function's own, much narrower internal read-to-write window, with no
	 * connection to whatever the human was shown. There is no legitimate correction call without a prior
	 * insrc_present/workflow.correctionPresentable read to take this value from.
	 */
	readonly expectedHeadHash: string;
}

export type WorkflowCorrectResult =
	| { readonly corrected: { readonly path: string; readonly priorHash: string; readonly newHash: string; readonly revision: number } }
	| { readonly refused:   { readonly path: string; readonly reason: string } };

/** Whether `candidate` (need not exist) resolves inside `repoPath`, through symlinks where they exist. A
 *  lexical '..' escape or a symlink pointing outside is never "inside", regardless of what the string looks like. */
function isWithinRepo(repoPath: string, candidate: string): boolean {
	const real = (p: string): string => { try { return realpathSync(p); } catch { return resolve(p); } };
	const rel = relative(real(repoPath), real(candidate));
	return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
}

/**
 * Whether `name` identifies an artifact with a genuine head-content hash-mismatch -- the one state 'correct'
 * exists to resolve. insrc_present's own pending-approval list (pendingWorkflow/listPendingArtifacts) is
 * curated for the IDE review pane's own documented contract: it deliberately excludes TASK entirely and
 * filters out an already-approved head, neither of which applies to a correction target (a TASK is exactly
 * what Story s6's own defect was, and a hash-mismatch is only ever found on a head that was, or still claims
 * to be, approved). insrc_present falls back to this check for a declared name the pending list does not
 * recognize, so a caller following insrc_workflow_correct's own present-ask-approve contract can actually
 * satisfy it. Returns undefined for anything else (missing, unreadable, or no real mismatch) -- never throws.
 */
export interface HashMismatchedArtifact {
	readonly artifactId: string;
	readonly jsonPath:   string;
	readonly headHash:   string;
	/** The exact fields `contentHash` (lifecycle.ts) covers -- the WHOLE of what a correction preview has
	 *  to show, not just the body (code review round 6 finding 2: the envelope description and citations
	 *  are also part of what the write certifies, and a mismatch can be caused by either changing alone). */
	readonly description: string;
	readonly body:         Readonly<Record<string, unknown>>;
	readonly citations:    readonly unknown[];
	/** Story e1bfe4a4 s3: the record's drift flag, when it carries one (a correction target can be flagged too). */
	readonly drift?:       DriftView | undefined;
}

const driftOfHead = (lifecycle: unknown): DriftView | undefined => driftViewOf({ lifecycle });

export function hashMismatchedArtifact(repoPath: string, name: string): HashMismatchedArtifact | undefined {
	let jsonPath: string;
	try {
		if (name.endsWith('.md') || name.endsWith('.html')) {
			const absolute = isAbsolute(name) ? name : join(repoPath, name);
			// jsonPathForMd reads the INPUT file's own marker to resolve it; that read must itself stay inside
			// the repo (a symlink in-repo but pointing at an external file would otherwise have its marker
			// read as trusted content before the resolved jsonPath is ever checked below) -- code review round
			// 3 finding 3. Checked before jsonPathForMd ever opens the file, not only on what it resolves to.
			if (!isWithinRepo(repoPath, absolute)) return undefined;
			jsonPath = jsonPathForMd(absolute);
		} else {
			// A bare artifact id, or a '<id>.json' name -- both name the SAME canonical hash-flat store entry
			// (ARTIFACTS_DIR), never a path a caller would construct by hand for this kind of name.
			const id = name.endsWith('.json') ? basename(name).replace(/\.json$/, '') : name;
			jsonPath = artifactJsonPath(repoPath, id);
		}
	} catch { return undefined; }
	// This is registered read-only (repo-call-audit.ts), so the repo gate's own path-containment check
	// (repo-call-gate.ts, modifying calls only) never runs for it; the RESOLVED path (what the marker, or the
	// bare id, maps to) is checked again here, independent of the input check above.
	if (!isWithinRepo(repoPath, jsonPath)) return undefined;
	if (!existsSync(jsonPath)) return undefined;
	const id = artifactIdOf(jsonPath);
	try {
		const rawBytes = readFileSync(jsonPath, 'utf8');
		const decoded = decodeArtifactHead(id, rawBytes);
		const view = { description: decoded.artifact.description, payload: decoded.artifact.payload, lifecycle: decoded.artifact.lifecycle };
		if (checkHeadIntegrity(view).ok) return undefined;
		// A correction preview is never the rendered .md -- that render can be, and here specifically IS,
		// stale relative to the canonical JSON head (that staleness is how a hash-mismatch exists at all).
		// Every correction target is therefore opened the SAME document-less way pending.ts's own
		// toDescriptor already opens an AMD amendment: by id, through the evidence read
		// (workflow.deliveryEvidence), which renders straight from this same canonical head, never a
		// markdown file that could disagree with what 'correct' is actually about to certify (code review
		// round 3 finding 1).
		// headHash (journal.ts's headHashOf) of these SAME bytes: the caller can carry it forward as
		// correctWorkflowTarget's own expectedHeadHash, binding the eventual correction call back to
		// exactly this preview (code review round 4 finding 3).
		return {
			artifactId: id, jsonPath, headHash: headHashOf(rawBytes),
			description: decoded.artifact.description, body: decoded.artifact.payload.body, citations: decoded.artifact.payload.citations,
			...(driftOfHead(decoded.artifact.lifecycle) !== undefined ? { drift: driftOfHead(decoded.artifact.lifecycle) } : {}),
		};
	} catch { return undefined; }
}

/**
 * Resolve ONE artifact's hash-mismatch via the 'correct' lifecycle operation, gated by the SAME present-ask-approve
 * discipline every other lifecycle action requires (enforced one layer up, by the caller, before this ever runs --
 * this function does not itself prompt). Refuses, rather than guessing, for every case 'correct' is not meant for:
 * no real mismatch (nothing to fix), a different Integrity reason (e.g. head-ahead-of-log, already handled by the
 * existing adoption path on the next ordinary approve/review/complete), a missing artifact, or an illegal status.
 */
export async function correctWorkflowTarget(req: WorkflowCorrectRequest): Promise<WorkflowCorrectResult> {
	// jsonPathForMd resolves a '.md'/'.html' name by reading ITS OWN insrc:artifact marker; a NONEXISTENT one
	// never gets that far -- readArtifactIdMarker swallows the read failure and jsonPathForMd throws a
	// generic "no marker was found" Error, not the ArtifactNotFoundError a caller following this tool's own
	// documented ArtifactNotFoundError contract expects for a missing artifact (surfaced here for a bare
	// id/'.json' name already, via store.readWithHistory below). Converted to the same error type for a
	// '.md'/'.html' name whose own file genuinely does not exist.
	let jsonPath: string;
	try {
		jsonPath = jsonPathForMd(req.artifactPath);
	} catch (err) {
		const absolute = isAbsolute(req.artifactPath) ? req.artifactPath : join(req.repoPath, req.artifactPath);
		if ((req.artifactPath.endsWith('.md') || req.artifactPath.endsWith('.html')) && !existsSync(absolute)) {
			throw new ArtifactNotFoundError(`no head for '${req.artifactPath}' -- the file itself does not exist`);
		}
		throw err;
	}
	const id = artifactIdOf(jsonPath);
	const actor = req.actor ?? GATE_ACTOR;
	// ONE raw read -- the content view, the integrity check and the digest carried into apply()'s locked
	// re-check all come from these SAME bytes. Two separate reads (readWithHistory, then a second raw read
	// for the digest) left a window where the file could change between them: the digest would then bind
	// the write to content this precheck never actually looked at (code review round 3 finding 2, a second
	// instance of the same class of gap round 2 finding 2 closed one level up). A read failure here throws
	// (ArtifactNotFoundError for a missing artifact, surfaced as-is) rather than silently proceeding without
	// the digest -- this precheck fails closed, never open.
	const realJsonPath = artifactJsonPath(req.repoPath, id);
	let rawBytes: string;
	try {
		rawBytes = readFileSync(realJsonPath, 'utf8');
	} catch (err) {
		if ((err as NodeJS.ErrnoException).code === 'ENOENT') throw new ArtifactNotFoundError(`no head for ${id} at ${realJsonPath}`);
		throw err;
	}
	const decoded = decodeArtifactHead(id, rawBytes);
	const changeLog = await req.lifecycle.store.history.log(id);
	const view = { description: decoded.artifact.description, payload: decoded.artifact.payload, lifecycle: decoded.artifact.lifecycle };
	const priorHash = decoded.artifact.lifecycle.revision.contentHash;
	// Carried into apply()'s own locked re-check (lifecycle-service.ts) as TransitionDetail.expectedHeadHash,
	// so a head that changed between this unlocked snapshot and the locked write refuses rather than
	// certifying content this precheck never actually reviewed.
	const priorHeadHash = headHashOf(rawBytes);
	// The caller-supplied digest from an EARLIER preview (insrc_present's own correctionPresentable call)
	// binds this call all the way back to that moment, not just to this function's own read -- the window
	// code review round 4 finding 3 described (a human could take minutes to decide, in a VS Code panel,
	// between seeing the content and the correction call actually running). REQUIRED (code review round 8
	// finding 1): an omitted digest meant this check simply never ran, leaving the write protected only by
	// this function's own much narrower internal window, with no binding to what the human actually saw.
	// Refused immediately, before even checking whether it is still mismatched: a digest mismatch already
	// means something changed since the caller looked, which is reason enough on its own.
	if (req.expectedHeadHash !== priorHeadHash) {
		return { refused: { path: jsonPath, reason: `${id} no longer matches the content it was previewed with (expectedHeadHash mismatch) -- something changed since this correction was presented for approval; re-present it and ask again` } };
	}
	// checkHeadIntegrity alone -- the head's OWN stored hash against its real current content -- is the ONLY
	// discrepancy 'correct' exists to fix. checkIntegrity's other reasons (head-ahead-of-log, log-ahead-of-head, or
	// a head/log hash-tail mismatch that is not a head-content mismatch) can also surface as 'hash-mismatch' once
	// folded through the log, but rehashing the head's current content there would be a silent no-op that misapplies
	// 'correct' to a discrepancy it was never meant to touch.
	const ownIntegrity = checkHeadIntegrity(view);
	if (ownIntegrity.ok) {
		const overall = checkIntegrity(view, changeLog);
		if (overall.ok) return { refused: { path: jsonPath, reason: `${id} has no hash mismatch -- nothing to correct` } };
		return { refused: { path: jsonPath, reason: `${id} is in conflict (${overall.reason}), not a head-content hash-mismatch -- this is already handled by the existing adoption path on the next ordinary approve/review/complete, not what 'correct' is for` } };
	}
	try {
		const applied = await req.lifecycle.apply(id, 'correct', actor, {
			...(req.note !== undefined ? { reason: req.note } : {}),
			// Equal to priorHeadHash by now (the check above already refused otherwise) -- carried through
			// explicitly rather than re-deriving it, so apply()'s own locked re-check binds to the SAME value
			// this function just verified, not a freshly-recomputed one.
			expectedHeadHash: req.expectedHeadHash,
		});
		// applied.lifecycle is apply()'s own reconciled result (ApplyResult's `stored`), exactly what is now persisted --
		// the one authoritative source; entry.revision is the raw log entry's own snapshot, which can read a stale 0
		// when the artifact had no prior change-log entry to reconcile against.
		return { corrected: { path: jsonPath, priorHash, newHash: applied.lifecycle.revision.contentHash, revision: applied.lifecycle.revision.number } };
	} catch (err) {
		// LifecycleConflictError here is apply()'s OWN re-verified precondition (lifecycle-service.ts's op==='correct'
		// branch, re-checked under the artifact's write lock) refusing -- a race against a concurrent correction, or a
		// real conflict the gate's own unlocked precheck above could not see. Reported as a refusal, like every other
		// reason 'correct' declines, never as an uncaught exception out of this function.
		if (err instanceof IllegalTransitionError || err instanceof LifecycleConflictError) return { refused: { path: jsonPath, reason: err.message } };
		throw err;
	}
}

/** Whether the artifact at `jsonPath` is missing, or exists but is NOT yet `completed` --
 *  i.e. still a potential obstacle to a unit's roll-up. A missing artifact is not an
 *  obstacle: `ensureUnitHeads` creates it fresh (as `completeThroughService` already does). */
function stillOpen(jsonPath: string): boolean {
	if (!existsSync(jsonPath)) return false;
	try {
		const meta = (JSON.parse(readFileSync(jsonPath, 'utf8')) as { meta?: { lifecycle?: { status?: unknown } } }).meta;
		return meta?.lifecycle?.status !== 'completed';
	} catch {
		return true;
	}
}

/** Whether a BUILD artifact is itself `completed` but its Story or Epic has not rolled up --
 *  the state a fresh approval can never transition out of again (approveArtifactByJsonPath
 *  refuses a second transition from `completed`), so its completion rollup needs a retry
 *  path that does not depend on that transition running again. */
function buildAwaitingRollupRetry(repoPath: string, jsonPath: string): boolean {
	const name = basename(jsonPath);
	if (!name.startsWith('BUILD-')) return false;
	if (!existsSync(jsonPath)) return false;
	let meta: { lifecycle?: { status?: unknown } } | undefined;
	try {
		meta = (JSON.parse(readFileSync(jsonPath, 'utf8')) as { meta?: typeof meta }).meta;
	} catch {
		return false;
	}
	if (meta?.lifecycle?.status !== 'completed') return false;
	const key = ArtifactIds.parse(name.replace(/\.json$/, ''));
	if (key?.kind !== 'BUILD' || key.story === undefined) return false;
	const storyPath = artifactJsonPath(repoPath, ArtifactIds.make({ kind: 'STORY', epicHash: key.epicHash, story: key.story }));
	const epicPath = artifactJsonPath(repoPath, ArtifactIds.make({ kind: 'EPIC', epicHash: key.epicHash }));
	return stillOpen(storyPath) || stillOpen(epicPath);
}

/** JSON paths of every DEF/HLD/LLD/PLAN/BUILD artifact under `epicHash` that is
 *  not yet approved (its lifecycle is not approved). BUILD is the story-completion
 *  approval target, so it joins the batch sweep alongside the design artifacts. A
 *  BUILD already approved-or-beyond rejoins the sweep when its own completion rollup
 *  has not caught up (`buildAwaitingRollupRetry`), since that state is otherwise
 *  invisible to this filter. Sorted; malformed files skipped. */
function pendingArtifactJsonPaths(repoPath: string, epicHash: string): string[] {
	const dir = join(repoPath, ARTIFACTS_DIR);
	if (!existsSync(dir)) return [];
	const re = new RegExp(`^(DEF|HLD|LLD|PLAN|BUILD)-${epicHash}(-.*)?\\.json$`);
	const out: string[] = [];
	for (const name of readdirSync(dir).sort()) {
		if (!re.test(name)) continue;
		const jsonPath = join(dir, name);
		try {
			const meta = (JSON.parse(readFileSync(jsonPath, 'utf8')) as { meta?: unknown }).meta;
			if (approvalStateOf(meta) !== 'approved' || buildAwaitingRollupRetry(repoPath, jsonPath)) out.push(jsonPath);
		} catch { /* malformed — skip */ }
	}
	return out;
}

const GATE_ACTOR: Actor = { id: 'insrc:approval', kind: 'system', properties: {} };
/**
 * Story e1bfe4a4 s3: when the BUILD of the bugfix whose ISSUE is `issueHash` is approved, mark each design record the
 * ISSUE's `designImpact` names as drifted, upstream = the ISSUE at its current revision. No ISSUE, or one without
 * designImpact, flags nothing; an unreadable ISSUE is reported as a failure and never undoes the approval.
 */
async function flagIssueDesignImpact(repoPath: string, issueHash: string, lifecycle: LifecycleService, actor: Actor): Promise<DriftFlagOutcome> {
	const issueId = issueArtifactId(issueHash);
	const path = artifactJsonPath(repoPath, issueId);
	if (!existsSync(path)) return { flagged: [], failures: [] };
	try {
		const impact = (JSON.parse(readFileSync(path, 'utf8')) as { body?: { designImpact?: unknown } }).body?.designImpact;
		if (impact === undefined) return { flagged: [], failures: [] };
		if (!isDesignImpact(impact)) throw new Error(`the designImpact of ${issueId} is not a list of { artifactId, change }`);
		if (impact.length === 0) return { flagged: [], failures: [] };
		const revision = (await lifecycle.inspect(issueId))?.lifecycle.revision.number ?? 0;
		const quotes = new Map(impact.map(d => [d.artifactId, d.change]));
		return await flagRecords(lifecycle, impact.map(d => d.artifactId), { entityId: issueId, type: 'ISSUE', relation: 'fixed-by' }, revision, actor, quotes);
	} catch (err) {
		return { flagged: [], failures: [{ artifactId: issueId, causedBy: issueId, reason: err instanceof Error ? err.message : String(err) }] };
	}
}

const artifactIdOf = (jsonPath: string): string => basename(jsonPath).replace(/\.json$/, '');
const REVIEWED_KINDS: readonly string[] = ['DEF', 'HLD', 'LLD'];
const APPROVED_OR_BEYOND: readonly string[] = ['approved', 'in-signoff', 'changes-requested', 'signed-off', 'completed'];

/** Approve a single artifact or a whole epic's pending set — daemon-safe (no
 *  cli/services dependency). Each artifact goes through approveArtifactByJsonPath
 *  (the review block-verdict gate), so a `ReviewBlockedError` routes the artifact
 *  into `skipped[]` rather than being dropped (non-lossy). Stamp-only: it does
 *  NOT run the tracker (gh-push/commit) leg — that stays in the cli-services
 *  `approve()` used by the TUI. Throws ArtifactMissingError (single not found)
 *  or NoPendingArtifactsError (empty epic sweep). */
export async function approveWorkflowTarget(
	req: WorkflowApproveRequest,
): Promise<WorkflowApproveResult> {
	const approveOpts = req.overrideReview !== undefined || req.defer !== undefined
		? { ...(req.overrideReview !== undefined ? { overrideReview: req.overrideReview } : {}), ...(req.defer !== undefined ? { defer: req.defer } : {}) }
		: undefined;
	const approved:   { path: string; result: ApprovalResult }[] = [];
	const skipped:    { path: string; reason: string; kind?: 'review-blocked' | 'team-refused' | 'epic-impact-missing' }[] = [];
	const codeReview: CodeReviewApprovalOutcome[] = [];
	const followOn: FollowOnOutcome[] = [];

	/** A BUILD target the team gate refuses goes to skipped[] before its record is created or merged. */
	const refuseBeforeRecord = async (jsonPath: string): Promise<boolean> => {
		const refusal = await authorizeApproval(jsonPath);
		if (refusal === undefined) return false;
		skipped.push({ path: jsonPath, reason: new TeamGateRefusedError(refusal.outcome, refusal.subject).reason });
		return true;
	};

	const lifecycle: LifecycleService = req.lifecycle;
	const actor = req.actor ?? GATE_ACTOR;
	/** The head and its change log must agree before a BUILD record is touched or anything is approved. */
	const refuseLogConflict = async (jsonPath: string): Promise<boolean> => {
		const seen = await lifecycle.inspect(artifactIdOf(jsonPath), { adoptable: true });
		if (seen === undefined || seen.integrity.ok) return false;
		skipped.push({ path: jsonPath, reason: new LifecycleConflictError(artifactIdOf(jsonPath), seen.integrity.reason).message });
		return true;
	};
	/** The BUILD record hook; with a service its content goes through the service's store, so the log stays in step. */
	const runBuildHook = async (jsonPath: string): Promise<void> => {
		const ref = buildRefFor(jsonPath);
		if (ref === undefined || existsSync(jsonPath)) return;
		await ensureBuildRecordOnCompletion(req.repoPath, ref, undefined, { writer: lifecycle, actor });
	};
	/**
	 * The heads completion needs: the Epic, the Story, and every Story the Define declares. A head that is missing is created as a
	 * draft, so an Epic can be held by a declared Story nobody has started.
	 */
	const ensureUnitHeads = async (epicHash: string, storyId: string): Promise<void> => {
		const epic = ArtifactIds.make({ kind: 'EPIC', epicHash });
		const ensure = async (id: string, parent?: string): Promise<void> => {
			if (existsSync(artifactJsonPath(req.repoPath, id))) return;
			await lifecycle.store.write({
				id, description: '', references: [], attachments: [], lifecycle: emptyLifecycle(0), payload: { body: {}, citations: [] },
				...(parent !== undefined ? { parent: { entityId: parent, type: 'EPIC', relation: 'derived-from' } } : {}),
			}, actor, { operation: 'create' });
		};
		await ensure(epic);
		const declared = await createCompletionEvidence(req.repoPath).declaredStories(epicHash);
		for (const story of new Set([storyId, ...declared])) await ensure(ArtifactIds.make({ kind: 'STORY', epicHash, story }), epic);
	};
	/**
	 * A BUILD approval completes the Story, and then the Epic, once their roll-up is true. The approval itself stands whatever this
	 * finds, so it never rejects: a failure is reported and a re-approval retries it. A unit the policy still requires signoff for
	 * stays approved (signoffHoldsCompletion), and settling that signoff runs the completion.
	 */
	const completeThroughService = async (jsonPath: string): Promise<FollowOnOutcome | undefined> => {
		const key = ArtifactIds.parse(artifactIdOf(jsonPath));
		if (key?.kind !== 'BUILD' || key.story === undefined) return undefined;
		const story = ArtifactIds.make({ kind: 'STORY', epicHash: key.epicHash, story: key.story });
		const epic = ArtifactIds.make({ kind: 'EPIC', epicHash: key.epicHash });
		const ctx = { overrideReview: req.overrideReview, holds: (unitId: string) => signoffHoldsCompletion(req.repoPath, unitId) };
		try {
			await ensureUnitHeads(key.epicHash, key.story);
			const { completed } = await lifecycle.completeIfRolledUp(story, actor, ctx);
			const open = (await lifecycle.inspect(story))?.status !== 'completed' ? story : (await lifecycle.inspect(epic))?.status !== 'completed' ? epic : undefined;
			const note = open === undefined ? (completed.length > 0 ? `completed ${completed.join(', ')}` : `${story} was already completed`) : await lifecycle.holdReason(open, ctx);
			return { kind: 'story-completion', artifactPath: jsonPath, ok: true, note, completed };
		} catch (err) {
			return { kind: 'story-completion', artifactPath: jsonPath, ok: false, note: err instanceof Error ? err.message : String(err), completed: [] };
		}
	};

	/** ISSUE-1b3caadf04023d33: a later Story's BUILD needs its "Epic impact:" paragraph; only an explicit overrideReview passes it. */
	const refuseEpicImpact = (jsonPath: string): boolean => {
		if (req.overrideReview !== undefined) return false;
		const impact = checkBuildEpicImpact(req.repoPath, jsonPath);
		if (!impact.applies || impact.ok) return false;
		skipped.push({ path: jsonPath, reason: impact.reason, ...(req.skipKinds === true ? { kind: EPIC_IMPACT_MISSING_KIND } : {}) });
		return true;
	};

	const approveOne = async (jsonPath: string): Promise<void> => {
		// A test record carries an Epic and a Story in its meta, so without this it
		// would be put through the code-review gate below and come back with that
		// gate's outcome. It is refused first, by kind, with no code-review outcome.
		if (isTestRecordJsonPath(jsonPath)) {
			skipped.push({ path: jsonPath, reason: NOT_APPROVABLE_REASON });
			return;
		}
		if (await refuseLogConflict(jsonPath)) return;
		// A BUILD already completed, whose Story/Epic rollup has not caught up (e.g. an
		// earlier rollup attempt failed on a now-fixed sibling conflict), retries just the
		// rollup here. approveArtifactByJsonPath would refuse a second transition from
		// 'completed' (IllegalTransitionError), so it is never attempted for this case.
		if (buildAwaitingRollupRetry(req.repoPath, jsonPath)) {
			const outcome = await completeThroughService(jsonPath);
			if (outcome !== undefined) followOn.push(outcome);
			return;
		}
		if (refuseEpicImpact(jsonPath)) return;
		// No automated review or cleanup is performed during approval.
		let completeAfter = false;
		try {
			approved.push({ path: jsonPath, result: await approveArtifactByJsonPath(jsonPath, { ...(approveOpts ?? {}), lifecycle, actor, ...(req.afterBuildApproval ? { afterBuildApproval: req.afterBuildApproval } : {}) }) });
			completeAfter = true;
		} catch (err) {
			if (err instanceof ReviewBlockedError) {
				skipped.push({ path: jsonPath, reason: err.summary, ...(req.skipKinds === true ? { kind: 'review-blocked' as const } : {}) });
			} else if (err instanceof TeamGateRefusedError) {
				skipped.push({ path: jsonPath, reason: err.reason, ...(req.skipKinds === true ? { kind: 'team-refused' as const } : {}) });
			} else if (err instanceof LifecycleConflictError || err instanceof ReviewRequiredError || err instanceof IllegalTransitionError) {
				skipped.push({ path: jsonPath, reason: err.message });
			} else {
				throw err;   // ArtifactMissingError / no-meta — surface, not skip
			}
		}
		// The approval stands whatever completing the Story finds: a failure here surfaces to the caller, and a retry finishes it.
		if (completeAfter) {
			const outcome = await completeThroughService(jsonPath);
			if (outcome !== undefined) followOn.push(outcome);
		}
	};

	if (req.artifactPath !== undefined) {
		const jsonPath = jsonPathForMd(req.artifactPath);
		// Completion hook: a controller-side build skips the validate phase, so its
		// BUILD ledger record may not exist yet. Create it when missing, preserving
		// any existing reviewed content before checking its review binding.
		if (basename(jsonPath).startsWith('BUILD-')) {
			// Authorize BEFORE the record is created or merged: a refused target changes nothing.
			if (await refuseBeforeRecord(jsonPath)) return { approved, skipped, codeReview };
			if (await refuseLogConflict(jsonPath)) return { approved, skipped, codeReview };
			// A BUILD with no record yet is refused here, before the hook creates its record and log: a refusal writes nothing.
			if (!existsSync(jsonPath) && refuseEpicImpact(jsonPath)) return { approved, skipped, codeReview };
			await runBuildHook(jsonPath);
		}
		if (!existsSync(jsonPath)) throw new ArtifactMissingError(`No artifact at ${jsonPath}`);
		await approveOne(jsonPath);
	} else if (req.epicHash !== undefined) {
		const pending = pendingArtifactJsonPaths(req.repoPath, req.epicHash);
		if (pending.length === 0) throw new NoPendingArtifactsError(`No pending artifacts under epic ${req.epicHash} to approve`);
		for (const p of pending) {
			if (basename(p).startsWith('BUILD-')) {
				if (await refuseBeforeRecord(p)) continue;
				if (await refuseLogConflict(p)) continue;
				await runBuildHook(p);
			}
			await approveOne(p);
		}
	} else {
		throw new Error('approveWorkflowTarget: exactly one of artifactPath | epicHash is required');
	}
	const driftFlagFailures = approved.flatMap(a => a.result.driftFlagFailures ?? []);
	return { approved, skipped, codeReview, ...(followOn.length > 0 ? { followOn } : {}), ...(driftFlagFailures.length > 0 ? { driftFlagFailures } : {}) };
}

/** Read `{ epicHash, storyId }` off an artifact JSON's meta. Returns undefined
 *  when the file is missing / unparseable / has no meta — the code-review gate
 *  then never runs (the subsequent approve surfaces the real error). */
function readArtifactMeta(jsonPath: string): { epicHash?: string; storyId?: string } | undefined {
	try {
		if (!existsSync(jsonPath)) return undefined;
		const meta = (JSON.parse(readFileSync(jsonPath, 'utf8')) as { meta?: { epicHash?: string; storyId?: string } }).meta;
		return typeof meta === 'object' && meta !== null ? meta : undefined;
	} catch {
		return undefined;
	}
}

/** Inverse of `buildArtifactId`: parse `{ epicHash, storyId }` out of a
 *  `BUILD-<epicHash>-<storyId>[.json|.md]` path basename. The FIRST `-`-segment is
 *  the epicHash and the REST (joined by `-`) is the storyId, so a hyphen-bearing
 *  storyId (`s2-x`) round-trips. Returns undefined for a non-BUILD basename or an
 *  empty component. Exported for the completion-record round-trip test. */
export function parseBuildArtifactRef(jsonOrMdPath: string): { epicHash: string; storyId: string } | undefined {
	const b = basename(jsonOrMdPath).replace(/\.(json|md)$/, '');
	if (!b.startsWith('BUILD-')) return undefined;
	const rest = b.slice('BUILD-'.length);
	const dash = rest.indexOf('-');
	if (dash < 0) return undefined;
	const epicHash = rest.slice(0, dash);
	const storyId = rest.slice(dash + 1);
	if (epicHash.length === 0 || storyId.length === 0) return undefined;
	return { epicHash, storyId };
}

/** Resolve the `{ epicHash, storyId }` for a BUILD artifact — prefer the on-disk
 *  meta (when the json exists with both fields), else parse it from the filename.
 *  Returns undefined when neither yields a complete ref. */
function buildRefFor(jsonPath: string): { epicHash: string; storyId: string } | undefined {
	const meta = readArtifactMeta(jsonPath);
	if (meta !== undefined && meta.epicHash !== undefined && meta.storyId !== undefined) {
		return { epicHash: meta.epicHash, storyId: meta.storyId };
	}
	return parseBuildArtifactRef(jsonPath);
}

export interface RejectionResult {
	readonly workflow:    string;
	readonly path:        string;
	readonly rejectedAt:  string;
	readonly rejectReason: string;
}

/** What a decision other than an approval needs: the repository's lifecycle service, and who decides. */
export interface DecisionOptions {
	readonly lifecycle: LifecycleService;
	/** The actor the service records; the approval gate itself when absent. */
	readonly actor?:    Actor | undefined;
}

/** Same as `approveArtifactByJsonPath` but rejects: the lifecycle takes the artifact to rejected and its change log keeps the reason. */
export async function rejectArtifactByJsonPath(jsonPath: string, reason: string, opts: DecisionOptions): Promise<RejectionResult> {
	if (isTestRecordJsonPath(jsonPath)) throw new NotApprovableError(jsonPath);
	if (!existsSync(jsonPath)) {
		throw new ArtifactMissingError(`No artifact at ${jsonPath}`);
	}
	if (typeof reason !== 'string' || reason.trim().length === 0) {
		throw new Error(`reject requires a non-empty --reason`);
	}
	const artifact = JSON.parse(readFileSync(jsonPath, 'utf8')) as { meta?: { workflow?: string } };
	if (typeof artifact.meta !== 'object' || artifact.meta === null) {
		throw new Error(`Artifact at ${jsonPath} has no meta`);
	}
	const done = await opts.lifecycle.apply(artifactIdOf(jsonPath), 'reject', opts.actor ?? GATE_ACTOR, { reason });
	return { workflow: artifact.meta.workflow ?? 'unknown', path: jsonPath, rejectedAt: done.entry.timestamp, rejectReason: reason };
}

/** Given a human-facing artifact path (which the CLI accepts),
 *  resolve the canonical `.json`. Users almost always have the `.md`
 *  path handy.
 *
 *  The markdown is named by SLUG while the JSON is named by HASH, so
 *  we can't just swap the extension — the basenames differ. Instead we
 *  read the `<!-- insrc:artifact <ID> -->` marker the renderer embeds
 *  and rebuild the JSON path from the repo root. Falls back to the
 *  legacy dir+extension swap when the marker is absent (a hand-written
 *  or pre-slug `.md`) and for the `docs/stub/*` layout, where md + json
 *  sit side by side under the same slug basename. */
export function jsonPathForMd(mdPath: string): string {
	if (mdPath.endsWith('.json')) return mdPath;
	if (!mdPath.endsWith('.md') && !mdPath.endsWith('.html')) {
		throw new Error(`Expected a .md, .html, or .json path, got '${mdPath}'`);
	}
	// Stub artifacts keep md + json side by side, both slug-named.
	if (mdPath.includes('/docs/stub/')) {
		return swapExt(mdPath);
	}
	// Nested work-item md (docs/{epics|standalone}/<slug>-E.../[S.../]<KIND>.md):
	// the bare <KIND>.md filename no longer encodes the hash id, so the ONLY
	// mapping to the hash-flat json is via the embedded insrc:artifact marker
	// (sc2/lc1 — identity from the marker, never the path). The companion JSON
	// store stays hash-flat under ARTIFACTS_DIR (out of scope, unchanged).
	const id = readArtifactIdMarker(mdPath);
	const repoRoot = repoRootFromDocsPath(mdPath);
	if (id !== undefined && repoRoot !== undefined) {
		return join(repoRoot, ARTIFACTS_DIR, `${id}.json`);
	}
	throw new Error(
		`jsonPathForMd: cannot resolve the canonical JSON for '${mdPath}' — a nested ` +
		`work-item artifact md must carry an insrc:artifact marker (its path no longer ` +
		`encodes the hash id). ${id === undefined ? 'No marker was found.' : 'Path is not under docs/epics|standalone/.'}`,
	);
}

/** Reads the embedded `insrc:artifact` marker from a rendered md/html
 *  file. Returns undefined if the file can't be read or has no marker. */
function readArtifactIdMarker(mdPath: string): string | undefined {
	try {
		const head = readFileSync(mdPath, 'utf8').slice(0, 4096);
		const m = ARTIFACT_ID_MARKER_RE.exec(head);
		return m?.[1];
	} catch {
		return undefined;
	}
}

/** `.../docs/epics/<slug>-E.../S<nnn>/LLD.md` → `.../` (the repo root). Returns
 *  undefined when the path has no recognised docs root. The nested work-item
 *  roots (docs/epics, docs/standalone — sc2) plus the side-by-side stub dir. */
function repoRootFromDocsPath(p: string): string | undefined {
	for (const dir of ['docs/epics', 'docs/standalone', STUB_DIR]) {
		const seg = `/${dir}/`;
		const i = p.indexOf(seg);
		if (i >= 0) return p.slice(0, i);
	}
	return undefined;
}

/** Swap a trailing `.md` / `.html` for `.json`. */
function swapExt(p: string): string {
	return p.replace(/\.(md|html)$/, '.json');
}

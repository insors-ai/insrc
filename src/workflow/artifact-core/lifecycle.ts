/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The lifecycle rules (sc4, owned by s3): the closed transition table, the content hash, the
 * revision and draft fall-back, and the integrity check. Pure: no disk, no clock except where a
 * caller passes none to `transition`.
 */

import { createHash } from 'node:crypto';

import { ArtifactIds, InvalidArtifactKeyError } from '../artifact-ids.js';
import { IllegalTransitionError, TerminalArtifactError, UnreadableChildError } from './types.js';
import type {
	Actor, Approval, Artifact, ChangeLogEntry, IntegrityReason, Lifecycle, Operation, Reference, Review, Signoff, Staleness, Status,
} from './types.js';

// ---------------------------------------------------------------------------
// The closed table
// ---------------------------------------------------------------------------

export type LifecycleOperation =
	| 'request-review' | 'review' | 'approve' | 'reject' | 'open-signoff' | 'signoff-changes' | 'signed-off'
	| 'complete' | 'reopen' | 'withdraw' | 'supersede' | 'mark-stale' | 'ack-stale' | 'record-override' | 'correct' | 'resume';

export interface Step {
	readonly from: readonly Status[];
	/** The status the step lands on; 'same' leaves it where it is. */
	readonly to:   Status | 'same';
}

/** Statuses a unit can still leave by the ordinary operations. */
export const TERMINAL: readonly Status[] = ['completed', 'withdrawn', 'superseded'];
const NON_TERMINAL: readonly Status[] = ['draft', 'pending-review', 'approved', 'in-signoff', 'changes-requested', 'signed-off', 'rejected'];

export const LIFECYCLE_TABLE: Readonly<Record<LifecycleOperation, Step>> = Object.freeze({
	'request-review':  { from: ['draft'], to: 'pending-review' },
	'review':          { from: ['draft', 'pending-review'], to: 'draft' },
	'approve':         { from: ['draft'], to: 'approved' },
	'reject':          { from: ['draft', 'approved', 'in-signoff'], to: 'rejected' },
	'open-signoff':    { from: ['approved', 'changes-requested'], to: 'in-signoff' },
	'signoff-changes': { from: ['in-signoff'], to: 'changes-requested' },
	'signed-off':      { from: ['in-signoff'], to: 'signed-off' },
	'complete':        { from: ['approved', 'signed-off'], to: 'completed' },
	'reopen':          { from: ['completed'], to: 'draft' },
	'withdraw':        { from: NON_TERMINAL, to: 'withdrawn' },
	'supersede':       { from: NON_TERMINAL, to: 'superseded' },
	// A completed record can still drift from a later approved change (sc4), so both are allowed from 'completed' too.
	'mark-stale':      { from: [...NON_TERMINAL, 'completed'], to: 'same' },
	'ack-stale':       { from: [...NON_TERMINAL, 'completed'], to: 'same' },
	'record-override': { from: ['approved', 'in-signoff', 'signed-off'], to: 'same' },
	/** Reconciles a stale revision.contentHash with the artifact's REAL current content (review r-s1, hash-mismatch repair) -- status-preserving like 'mark-stale'/'ack-stale', and deliberately excluded from `INTEGRITY_CHECKED` in lifecycle-service.ts so it can run against an artifact that check already refuses every other operation on. */
	// 'draft', never 'same': a hash-mismatch means the content under any existing approval/review could not be
	// verified as what was actually certified, so 'correct' can never preserve that decision over content it did
	// not itself verify -- it returns to draft for a fresh one, exactly as an ordinary content change already does.
	'correct':         { from: NON_TERMINAL, to: 'draft' },
	/** Clears the deferral an ISSUE was approved with, so its bugfix chain can start; refused without one. */
	'resume':          { from: ['approved'], to: 'same' },
});

export const LIFECYCLE_OPERATIONS = Object.keys(LIFECYCLE_TABLE) as readonly LifecycleOperation[];

export function isLifecycleOperation(op: string): op is LifecycleOperation {
	return Object.prototype.hasOwnProperty.call(LIFECYCLE_TABLE, op);
}

/**
 * Throws IllegalTransitionError unless `from` to `to` is a step of the closed table. With `op` the step is that
 * operation's; without it any operation that makes the step will do. `cascade` lets `complete` start from any
 * non-terminal status (a unit's completion freezes its dependent records).
 */
export function assertLegalStatusChange(from: Status, to: Status, op?: Operation, cascade = false): void {
	if (op !== undefined) {
		if (!isLifecycleOperation(op)) throw new IllegalTransitionError(`'${op}' is not a lifecycle operation`);
		const step = LIFECYCLE_TABLE[op];
		const fromOk = step.from.includes(from) || (cascade && op === 'complete' && NON_TERMINAL.includes(from));
		const target = step.to === 'same' ? from : step.to;
		if (!fromOk || target !== to) throw new IllegalTransitionError(`${op} cannot take an artifact from ${from} to ${to}`);
		return;
	}
	if (from === to) return;
	const reachable = LIFECYCLE_OPERATIONS.some(o => {
		const step = LIFECYCLE_TABLE[o];
		return step.to === to && (step.from.includes(from) || (cascade && o === 'complete' && NON_TERMINAL.includes(from)));
	});
	if (!reachable) throw new IllegalTransitionError(`no lifecycle operation takes an artifact from ${from} to ${to}`);
}

// ---------------------------------------------------------------------------
// Content hash
// ---------------------------------------------------------------------------

function sortKeys(v: unknown): unknown {
	if (Array.isArray(v)) return v.map(sortKeys);
	if (typeof v === 'object' && v !== null) {
		// fromEntries defines own properties, so a JSON-owned '__proto__' key survives
		return Object.fromEntries(Object.keys(v).sort().map(k => [k, sortKeys((v as Record<string, unknown>)[k])]));
	}
	return v;
}

/** Canonical JSON: the persisted form (so toJSON values count as what they persist as), keys sorted, undefined dropped. */
function canonicalJson(v: unknown): string {
	const persisted = JSON.stringify(v);
	return JSON.stringify(sortKeys(persisted === undefined ? null : JSON.parse(persisted)));
}

/** sha-256 hex of the canonical JSON of {description, body, citations}: what a revision covers. */
export function contentHash(description: string, payload: { readonly body: unknown; readonly citations: unknown }): string {
	return createHash('sha256').update(canonicalJson({ description, body: payload.body, citations: payload.citations })).digest('hex');
}

/** The part of a head the lifecycle rules read. */
export interface ContentView {
	readonly description: string;
	readonly payload:     { readonly body: unknown; readonly citations: unknown };
	readonly lifecycle:   Lifecycle;
}

const hashOf = (v: ContentView): string => contentHash(v.description, v.payload);

// ---------------------------------------------------------------------------
// Integrity
// ---------------------------------------------------------------------------

export type Integrity = { readonly ok: true } | { readonly ok: false; readonly reason: IntegrityReason };

/** The part of the integrity check that needs no history: the stored hash against the head's own content. */
export function checkHeadIntegrity(a: ContentView): Integrity {
	const stored = a.lifecycle.revision.contentHash;
	return stored !== '' && stored !== hashOf(a) ? { ok: false, reason: 'hash-mismatch' } : { ok: true };
}

/**
 * Head against log. Given the log, the head is compared with the last entry that carries a revision, so a revision-less entry
 * (a build round, a feedback post receipt) after it can never stand in for it. Given one entry, that entry is the comparison (a
 * caller that has already picked it). An empty stored hash has nothing to compare; a log with no revision-bearing entry is no
 * history, so it cannot be ahead of the head.
 */
export function checkIntegrity(a: ContentView, log: ChangeLogEntry | readonly ChangeLogEntry[] | undefined): Integrity {
	const own = checkHeadIntegrity(a);
	if (!own.ok) return own;
	const logTail = Array.isArray(log) ? [...(log as readonly ChangeLogEntry[])].reverse().find(e => e.revision !== undefined) : log as ChangeLogEntry | undefined;
	const head = a.lifecycle.revision;
	if (head.contentHash === '' || logTail?.revision === undefined) return { ok: true };
	if (head.number > logTail.revision.number) return { ok: false, reason: 'head-ahead-of-log' };
	if (head.number < logTail.revision.number) return { ok: false, reason: 'log-ahead-of-head' };
	if (logTail.revision.contentHash !== '' && logTail.revision.contentHash !== head.contentHash) return { ok: false, reason: 'hash-mismatch' };
	return { ok: true };
}

// ---------------------------------------------------------------------------
// Revision and the fall-back to draft
// ---------------------------------------------------------------------------

/**
 * The lifecycle to store for a write. The hash and the number are always computed here, whatever revision the caller
 * supplied. A content change (the hash of the prior head's OWN content against the new content, never the stored
 * hash) returns the artifact to draft and leaves approval, review and signoffs at the revision numbers they were made
 * at. Without one, the number does not move and a status change must be a step of the closed table.
 */
export function reconcileLifecycle(
	prior: ContentView | undefined, next: ContentView, revisionNumber: number, by: Actor, at: string,
): { readonly lifecycle: Lifecycle; readonly contentChanged: boolean } {
	const hash = hashOf(next);
	if (prior === undefined) {
		if (next.lifecycle.status !== 'draft') throw new IllegalTransitionError(`a new artifact starts as draft, not ${next.lifecycle.status}`);
		return { lifecycle: { ...next.lifecycle, revision: { number: revisionNumber, contentHash: hash, at, by } }, contentChanged: true };
	}
	const contentChanged = hashOf(prior) !== hash;
	if (contentChanged) {
		if (TERMINAL.includes(prior.lifecycle.status)) {
			throw new TerminalArtifactError(`the content of a ${prior.lifecycle.status} artifact cannot change; reopen it first`);
		}
		return { lifecycle: { ...next.lifecycle, status: 'draft', revision: { number: revisionNumber, contentHash: hash, at, by } }, contentChanged };
	}
	assertLegalStatusChange(prior.lifecycle.status, next.lifecycle.status);
	const { at: priorAt, by: priorBy } = prior.lifecycle.revision;
	return { lifecycle: { ...next.lifecycle, revision: { number: revisionNumber, contentHash: hash, at: priorAt, by: priorBy } }, contentChanged };
}

// ---------------------------------------------------------------------------
// transition
// ---------------------------------------------------------------------------

export interface TransitionDetail {
	/** For review: who reviewed, as which party, with what verdict. The revision and time are filled in. */
	readonly review?:        { readonly reviewer: Actor; readonly party: Review['party']; readonly verdict: Review['verdict']; readonly counts: Review['counts']; readonly report?: Reference | undefined } | undefined;
	readonly override?:      { readonly reason: string } | undefined;
	/** For 'approve' of an ISSUE: approve it but hold its bugfix chain until a confirmed 'resume'. */
	readonly defer?:         { readonly reason: string } | undefined;
	/** For 'approve' of an AMD: stamp the approval with the drift marker (its altered LLDs are flagged instead of hash-compared). */
	readonly driftTargeted?: boolean | undefined;
	readonly request?:       Reference | undefined;
	readonly signoffActors?: readonly Actor[] | undefined;
	readonly upstream?:      { readonly upstream: Reference; readonly upstreamRevision: number } | undefined;
	readonly supersededBy?:  Reference | undefined;
	readonly reason?:        string | undefined;
	/** A unit's completion freezes a dependent record whatever its status. */
	readonly cascade?:       boolean | undefined;
	/** For 'correct', 'withdraw', 'supersede' and 'resume': the raw file hash (journal.ts's headHashOf) the caller's own earlier, UNLOCKED read saw.
	 *  Binds the write to that exact snapshot -- a head that changed between that read and this call's own
	 *  locked read (code review round 2 finding 2: the body swapped for a DIFFERENT one, still hash-mismatched,
	 *  in the window between the gate's precheck and this write) refuses rather than certifying content the
	 *  caller never actually reviewed. */
	readonly expectedHeadHash?: string | undefined;
}


const isRecordValue = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const hasText = (v: unknown): boolean => typeof v === 'string' && v.length > 0;
/** A reference needs the three text fields every Reference has. */
function needReference(value: Reference | undefined, op: string, what: string): Reference {
	const ref = need(value, op, what);
	if (!hasText(ref.entityId) || !hasText(ref.type) || !hasText(ref.relation)) throw new IllegalTransitionError(`${op} needs ${what} with an entityId, a type and a relation`);
	return ref;
}

function need<T>(value: T | undefined, op: string, what: string): T {
	if (value === undefined || (typeof value === 'string' && value.trim().length === 0)) {
		throw new IllegalTransitionError(`${op} needs ${what}`);
	}
	return value;
}

/** The next lifecycle for one operation; pure and synchronous. `transition` is the async form the sc4 sketch names.
 *  `description`/`payload` are optional on every operation but 'correct' (every other case never reads them) --
 *  'correct' reads them directly off `a` itself (never a caller-supplied value, which could diverge from the real
 *  artifact) so its recomputed revision.contentHash is always a hash of what `a` actually, structurally IS. */
export function nextLifecycle(
	a: Pick<Artifact<unknown>, 'id' | 'lifecycle'> & { readonly description?: string | undefined; readonly payload?: { readonly body: unknown; readonly citations: unknown } | undefined },
	op: Operation, by: Actor, at: string, detail: TransitionDetail = {},
): Lifecycle {
	if (!isLifecycleOperation(op)) throw new IllegalTransitionError(`'${op}' is a content operation, not a lifecycle operation`);
	const lc = a.lifecycle;
	const step = LIFECYCLE_TABLE[op];
	const cascadeComplete = op === 'complete' && detail.cascade === true && NON_TERMINAL.includes(lc.status);
	if (!step.from.includes(lc.status) && !cascadeComplete) {
		throw new IllegalTransitionError(`${op} is not a step from ${lc.status}`);
	}
	const status = step.to === 'same' ? lc.status : step.to;
	const revision = lc.revision.number;
	switch (op) {
		case 'review': {
			const r = need(detail.review, op, 'a review');
			if (!isRecordValue(r.reviewer) || !hasText(r.reviewer.id) || (r.party !== 'controller' && r.party !== 'daemon')
				|| (r.verdict !== 'pass' && r.verdict !== 'warn' && r.verdict !== 'block') || !isRecordValue(r.counts)) {
				throw new IllegalTransitionError('review needs a reviewer, a party (controller or daemon), a verdict (pass, warn or block) and counts');
			}
			return { ...lc, status, review: { revision, reviewer: r.reviewer, party: r.party, verdict: r.verdict, counts: r.counts, at, ...(r.report !== undefined ? { report: r.report } : {}) } };
		}
		case 'approve': {
			const override = detail.override?.reason !== undefined && detail.override.reason.trim().length > 0 ? detail.override : undefined;
			let deferral: { reason: string } | undefined;
			if (detail.defer !== undefined) {
				if (detail.defer.reason.trim().length === 0) throw new IllegalTransitionError(`${op} needs a defer reason`);
				if (ArtifactIds.parse(a.id)?.kind !== 'ISSUE') throw new IllegalTransitionError(`${op} can defer only an ISSUE`);
				deferral = { reason: detail.defer.reason };
			}
			const approval: Approval = {
				revision, by, at,
				...(override !== undefined ? { override: { reason: override.reason } } : {}),
				...(deferral !== undefined ? { deferral } : {}),
				...(detail.driftTargeted === true && ArtifactIds.parse(a.id)?.kind === 'AMD' ? { driftTargeted: true as const } : {}),
			};
			return { ...lc, status, approval };
		}
		case 'record-override': {
			const reason = detail.override?.reason;
			if (reason === undefined || reason.trim().length === 0) throw new IllegalTransitionError(`${op} needs a reason`);
			if (ArtifactIds.parse(a.id)?.kind !== 'BUILD' || lc.approval === undefined) throw new IllegalTransitionError(`${op} needs an approved BUILD`);
			return { ...lc, status, approval: { ...lc.approval, override: { reason } } };
		}
		case 'resume': {
			if (lc.approval?.deferral === undefined) throw new IllegalTransitionError(`${op} needs an approval with a deferral`);
			const { deferral: _cleared, ...approval } = lc.approval;
			return { ...lc, status, approval };
		}
		case 'reject':
			need(detail.reason, op, 'a reason');
			return { ...lc, status };
		case 'withdraw':
			need(detail.reason, op, 'a reason');
			return { ...lc, status };
		case 'supersede':
			needReference(detail.supersededBy, op, 'the superseding reference');
			return { ...lc, status };
		case 'open-signoff': {
			const request = needReference(detail.request, op, 'the request reference');
			const signoff: Signoff = { revision, request, state: 'open', actors: [], at };
			return { ...lc, status, signoffs: [...lc.signoffs, signoff] };
		}
		case 'signoff-changes':
		case 'signed-off': {
			const latest = lc.signoffs[lc.signoffs.length - 1];
			if (latest === undefined || latest.state !== 'open') throw new IllegalTransitionError(`${op} needs an open signoff request`);
			const moved: Signoff = { ...latest, state: op === 'signed-off' ? 'completed' : 'changes-requested', actors: detail.signoffActors ?? [by], at };
			return { ...lc, status, signoffs: [...lc.signoffs.slice(0, -1), moved] };
		}
		case 'mark-stale': {
			const u = need(detail.upstream, op, 'the upstream reference and revision');
			needReference(u.upstream, op, 'the upstream reference');
			if (!Number.isInteger(u.upstreamRevision)) throw new IllegalTransitionError(`${op} needs an integer upstream revision`);
			const stale: Staleness = { upstream: u.upstream, upstreamRevision: u.upstreamRevision, since: at };
			return { ...lc, stale };
		}
		case 'ack-stale': {
			if (lc.stale === undefined) throw new IllegalTransitionError('ack-stale needs a stale artifact');
			need(detail.reason, op, 'a reason');
			const { stale: _cleared, ...rest } = lc;
			return { ...rest, status };
		}
		case 'correct': {
			if (a.description === undefined || a.payload === undefined) throw new IllegalTransitionError(`${op} needs the artifact's current description and payload`);
			// A hash-mismatch means the content under any existing approval/review/signoff could not be verified as
			// what was actually certified: all three are dropped. Approval/review follow the same convention an
			// ordinary content change already applies (storage.ts's reconcileLifecycleOf/withWorkflowLifecycle:
			// "approval and review belong to the revision they were made at"). Signoffs differ from that convention
			// here ONLY because of HOW it normally takes effect: an ordinary content change bumps revision.number,
			// so a kept signoff entry (tagged with the OLD number) stops matching signoffViewOf's own
			// `s.revision === current` lookup on its own, with no need to touch the entries themselves. 'correct'
			// deliberately never bumps the number (code review round 1 finding 4's own invariant), so a kept signoff
			// would still match as "current" for content it never actually attested to (code review round 2 finding
			// 3) -- cleared here instead, the one place this operation's own revision-number choice requires it.
			const { approval: _approval, review: _review, ...rest } = lc;
			return { ...rest, status, signoffs: [], revision: { number: revision + 1, contentHash: contentHash(a.description, a.payload), at, by } };
		}
		default:
			return { ...lc, status };
	}
}

/** The sc4 transition: the next lifecycle for one operation at the current time. Nothing is written. */
export async function transition(a: Pick<Artifact<unknown>, 'id' | 'lifecycle'>, op: Operation, by: Actor, detail?: TransitionDetail): Promise<Lifecycle> {
	return nextLifecycle(a, op, by, new Date().toISOString(), detail);
}

// ---------------------------------------------------------------------------
// Roll-up and unit membership
// ---------------------------------------------------------------------------

/** What roll-up and membership read: the strict child listing and the status of one head. */
export interface ChildStatusReader {
	childrenOfStrict(id: string): Promise<{ readonly children: readonly string[]; readonly unreadable: readonly string[] }>;
	/** The status of a head, or undefined when there is none. */
	statusOf(id: string): Promise<Status | undefined>;
}

/** The state of a Story's code review as completion sees it. Only clean and overridden allow a Story to complete. */
export interface CodeReviewEvidence {
	readonly kind:            'clean' | 'overridden' | 'blocked' | 'missing';
	readonly overrideReason?: string | undefined;
}

/** What completion needs to know that is not in the heads. */
export interface CompletionEvidence {
	taskBuildPassed(taskId: string): Promise<boolean>;
	/** Historical compatibility only; never consulted for completion. */
	storyCodeReview?(epicHash: string, storyId: string): Promise<CodeReviewEvidence>;
	/** Whether the Story's BUILD is approved or has moved on from approved. */
	storyBuildApproved(epicHash: string, storyId: string): Promise<boolean>;
	/** The explicit override reason on the approval of the Story's BUILD; a clean review is not one. */
	storyApprovalOverride(epicHash: string, storyId: string): Promise<string | undefined>;
	/** The Story ids the Epic's DEF lists; empty when it has no DEF. */
	declaredStories(epicHash: string): Promise<readonly string[]>;
	/** The Tasks a Story must account for. */
	storyTasks(epicHash: string, storyId: string): Promise<StoryTasks>;
}

/** Which Tasks a Story has: its finished set, a set that was never finished for the current plan, or none that it needs. */
export type StoryTasks =
	| { readonly kind: 'listed'; readonly taskIds: readonly string[] }
	| { readonly kind: 'not-created' }
	| { readonly kind: 'none-required' };

/** What holds a Story back: its Task set was never finished for the current plan, or these Tasks have no passing latest round. */
export interface StoryTaskHolds {
	readonly notCreated: boolean;
	readonly tasks:      readonly string[];
}

const IGNORED_CHILD: readonly Status[] = ['withdrawn', 'superseded'];

/**
 * The children of `id` of one kind that count towards its completion, with their statuses. Throws when a head of that kind
 * cannot be read: an unreadable head of any other kind can never be a counted child, so it does not block the completion.
 */
async function countedChildren(id: string, kind: 'TASK' | 'STORY', reader: ChildStatusReader): Promise<Status[]> {
	const { children, unreadable } = await reader.childrenOfStrict(id);
	const unreadableOfKind = unreadable.filter(u => ArtifactIds.parse(u)?.kind === kind);
	if (unreadableOfKind.length > 0) throw new UnreadableChildError(unreadableOfKind);
	const statuses: Status[] = [];
	const vanished: string[] = [];
	for (const child of children) {
		if (ArtifactIds.parse(child)?.kind !== kind) continue;
		const status = await reader.statusOf(child);
		if (status === undefined) vanished.push(child);
		else if (!IGNORED_CHILD.includes(status)) statuses.push(status);
	}
	if (vanished.length > 0) throw new UnreadableChildError(vanished);
	return statuses;
}

/**
 * What holds a Story back. A listed Task that is withdrawn or superseded is not counted; one with no head is unfinished. Each
 * counted Task is judged by its latest build round, not its status, so a later failing round always counts. Reads only.
 */
export async function storyTaskHolds(id: string, epicHash: string, storyId: string, reader: ChildStatusReader, evidence: CompletionEvidence): Promise<StoryTaskHolds> {
	const unreadable = (await reader.childrenOfStrict(id)).unreadable.filter(u => ArtifactIds.parse(u)?.kind === 'TASK');
	if (unreadable.length > 0) throw new UnreadableChildError(unreadable);
	const tasks = await evidence.storyTasks(epicHash, storyId);
	if (tasks.kind === 'not-created') return { notCreated: true, tasks: [] };
	if (tasks.kind === 'none-required') return { notCreated: false, tasks: [] };
	const holding: string[] = [];
	for (const task of tasks.taskIds) {
		const status = await reader.statusOf(task);
		if (status !== undefined && IGNORED_CHILD.includes(status)) continue;
		if (status === undefined || !(await evidence.taskBuildPassed(task))) holding.push(task);
	}
	return { notCreated: false, tasks: holding };
}

const STORY_SETTLED: readonly Status[] = ['completed', 'withdrawn', 'superseded'];

/**
 * 'completed' when the unit's completion condition is true now, otherwise undefined. Reads only.
 * A Task: its latest build round passed. A Story: its BUILD is approved and nothing holds it
 * under storyTaskHolds unless the BUILD's approval carries an explicit override. An Epic: at least one counted Story, every counted
 * Story completed, and every Story its DEF declares settled. Withdrawn and superseded children are not counted. Any other kind answers undefined.
 */
export async function rollUp(id: string, reader: ChildStatusReader, evidence: CompletionEvidence): Promise<Status | undefined> {
	const key = ArtifactIds.parse(id);
	if (key === undefined) throw new InvalidArtifactKeyError(`'${id}' is not an artifact id`);
	if (key.kind === 'TASK') return (await evidence.taskBuildPassed(id)) ? 'completed' : undefined;
	if (key.kind === 'STORY') {
		const story = key.story ?? '';
		if (!(await evidence.storyBuildApproved(key.epicHash, story))) return undefined;
		const holds = await storyTaskHolds(id, key.epicHash, story, reader, evidence);
		if (!holds.notCreated && holds.tasks.length === 0) return 'completed';
		return (await evidence.storyApprovalOverride(key.epicHash, story)) !== undefined ? 'completed' : undefined;
	}
	if (key.kind === 'EPIC') {
		const stories = await countedChildren(id, 'STORY', reader);
		if (stories.length === 0 || !stories.every(s => s === 'completed')) return undefined;
		for (const story of await evidence.declaredStories(key.epicHash)) {
			const status = await reader.statusOf(ArtifactIds.make({ kind: 'STORY', epicHash: key.epicHash, story }));
			if (status === undefined || !STORY_SETTLED.includes(status)) return undefined;
		}
		return 'completed';
	}
	return undefined;
}

const STORY_RECORD_KINDS = ['LLD', 'PLAN', 'BUILD', 'CR', 'TESTS', 'RECEIPTS', 'EXT'] as const;

/**
 * The artifacts a unit's completion freezes with it. A Story's: its LLD, PLAN, BUILD, CR, TESTS and EXT heads, its STORY head,
 * and the TASK, TASKS and DIAG heads that name it as parent (each DIAG keeps the sequence in its id). An Epic's: EPIC, DEF and HLD.
 * The unit itself is never one of its own members. Some of the ids may have no head; the caller skips those.
 */
export async function unitMembers(id: string, reader: ChildStatusReader): Promise<string[]> {
	const key = ArtifactIds.parse(id);
	if (key === undefined) throw new InvalidArtifactKeyError(`'${id}' is not an artifact id`);
	const members: string[] = [];
	if (key.kind === 'STORY' && key.story !== undefined) {
		for (const kind of STORY_RECORD_KINDS) members.push(ArtifactIds.make({ kind, epicHash: key.epicHash, story: key.story }));
		members.push(ArtifactIds.make({ kind: 'STORY', epicHash: key.epicHash, story: key.story }));
		for (const child of (await reader.childrenOfStrict(id)).children) {
			const kind = ArtifactIds.parse(child)?.kind;
			if (kind === 'TASK' || kind === 'TASKS' || kind === 'DIAG') members.push(child);
		}
	} else if (key.kind === 'EPIC') {
		for (const kind of ['EPIC', 'DEF', 'HLD'] as const) members.push(ArtifactIds.make({ kind, epicHash: key.epicHash }));
	}
	return [...new Set(members)].filter(m => m !== id);
}

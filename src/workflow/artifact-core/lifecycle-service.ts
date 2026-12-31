import type { CleanupResult } from '../review-history/compatibility.js';
/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * LifecycleService (sc4, owned by s3): applies one lifecycle operation at a time to a stored artifact and walks a finished
 * Task or Story up to the Story and Epic it completes. Every change goes through `ArtifactStore.update`, so the read of the
 * head and its log, the checks and the write cannot be interleaved with another writer of the same artifact.
 */

import { randomUUID } from 'node:crypto';
import { ArtifactIds } from '../artifact-ids.js';
import { getLogger } from '../../shared/logger.js';
import { LIFECYCLE_TABLE, checkHeadIntegrity, contentHash, checkIntegrity, isLifecycleOperation, nextLifecycle, rollUp, storyTaskHolds, unitMembers } from './lifecycle.js';
import type { ChildStatusReader, CompletionEvidence, Integrity, TransitionDetail } from './lifecycle.js';
import type { HeadPayload } from './codecs.js';
import type { ArtifactStore, WriteOptions } from './store.js';
import {
	ArtifactNotFoundError, IllegalTransitionError, LifecycleConflictError,
} from './types.js';
import type { Actor, ChangeLogEntry, Lifecycle, Operation, Reference, Status } from './types.js';
import { emptyLifecycle } from './decode.js';

const log = getLogger('lifecycle-service');

/** The actor of an entry the service writes on nobody's behalf: the adoption of a raw content write. */
const SYSTEM_ACTOR: Actor = { id: 'insrc:system', kind: 'system', properties: {} };

/** What one call knows that the service does not: the override reason the approval in hand carries. */
export interface EvidenceContext {
	readonly overrideReview?: string | undefined;
	/**
	 * Says whether a unit's completion is held for now (signoff the policy requires is still to come). The completion walk asks it
	 * for every unit whose roll-up holds and stops at one it holds, so the units above it are not completed either. Absent, nothing is held.
	 */
	readonly holds?: ((unitId: string) => boolean | Promise<boolean>) | undefined;
}

export interface LifecycleServiceDeps {
	readonly store:    ArtifactStore;
	/** The evidence, or a factory that builds it per call from the call's context (the approval's override reason). */
	readonly evidence: CompletionEvidence | ((ctx: EvidenceContext) => CompletionEvidence);
	readonly now?:     (() => Date) | undefined;
}

/** What a content write can say about its change log entry, and whether it may create the head. */
export interface ContentWriteOptions {
	readonly outcome?:    ChangeLogEntry['outcome'] | undefined;
	readonly references?: readonly Reference[] | undefined;
	/** Create the artifact through the store when it has no head yet. */
	readonly create?:     boolean | undefined;
	/** The feedback roots this revision addresses; absent means all of them when the revision moves. */
	readonly addresses?:  'all' | readonly string[] | undefined;
	/** Bind the write to these head bytes (sc1): a head that moved on is refused with head-changed-after-stage. */
	readonly expectedHeadHash?: string | undefined;
}

export interface ApplyResult {
 readonly cleanup?: CleanupResult;
	readonly lifecycle: Lifecycle;
	readonly entry:     ChangeLogEntry;
	/** False when the operation was `complete` and a complete entry already stands. */
	readonly recorded:  boolean;
}

/** Operations whose result is only trusted when the head and its log agree. */
const INTEGRITY_CHECKED: readonly Operation[] = ['approve', 'review', 'complete'];
/** Operations a caller may bind to the exact head bytes it was shown (the store refuses when they changed). */
const HEAD_BOUND: readonly Operation[] = ['correct', 'withdraw', 'supersede', 'resume', 'ack-stale'];
/** Ending operations that adopt like INTEGRITY_CHECKED, but only when bound to the head the user was shown (insrc_workflow_end). */
const ADOPTING_WHEN_BOUND: readonly Operation[] = ['withdraw', 'supersede'];

const UNITS = ['TASK', 'STORY', 'EPIC'] as const;

export class LifecycleService {
	private readonly reader: ChildStatusReader;

	/** The store every operation goes through. */
	get store(): ArtifactStore { return this.deps.store; }

	constructor(private readonly deps: LifecycleServiceDeps) {
		const store = deps.store;
		this.reader = {
			childrenOfStrict: id => store.childrenOfStrict(id),
			statusOf: async id => {
				try { return (await store.read(id)).lifecycle.status; }
				catch (err) { if (err instanceof ArtifactNotFoundError) return undefined; throw err; }
			},
		};
	}

	/** Apply one lifecycle operation. Writes and logs nothing when it throws before the write. */
	async apply(id: string, op: Operation, by: Actor, detail: TransitionDetail = {}, ctx: EvidenceContext = {}): Promise<ApplyResult> {
		const evidence = this.evidenceFor(ctx);
		if (!isLifecycleOperation(op)) throw new IllegalTransitionError(`'${op}' is a content operation, not a lifecycle operation`);
		const store = this.deps.store;
		const key = ArtifactIds.parse(id);
		const isUnit = key !== undefined && (UNITS as readonly string[]).includes(key.kind);
		let standing: { lifecycle: Lifecycle; entry: ChangeLogEntry } | undefined;
		let written: Lifecycle | undefined;

		// Checked by the store against the bytes it replaces. For the ending and resuming operations it is also checked before
		// the callback below judges the head, so a head that moved on reads as head-changed; 'correct' keeps its own order.
		const bound = HEAD_BOUND.includes(op) ? detail.expectedHeadHash : undefined;
		const early = bound !== undefined && op !== 'correct' ? { expectedHeadHash: bound } : {};
		const { entry } = await store.updateAndLog(id, by, async current => {
			const { changeLog, ...head } = current;

			// A head one content change past its log (a raw writer changed it) is adopted: logged once the operation is known to be legal.
			let adoption: ChangeLogEntry | undefined;
			if (INTEGRITY_CHECKED.includes(op) || (bound !== undefined && ADOPTING_WHEN_BOUND.includes(op))) {
				const integrity = checkIntegrity({ description: head.description, payload: head.payload, lifecycle: head.lifecycle }, changeLog);
				if (!integrity.ok) {
					adoption = integrity.reason === 'head-ahead-of-log' ? this.adoptionOf(head, changeLog, op) : undefined;
					if (adoption === undefined) throw new LifecycleConflictError(id, integrity.reason);
				}
			}

			// 'correct' is deliberately NOT in INTEGRITY_CHECKED (it must never adopt a head-ahead-of-log the way approve
			// does); it re-verifies its OWN precondition here instead, against the head/log this callback just read under
			// the artifact's own write queue -- never the caller's earlier, unlocked read, which could be stale by the time
			// this runs (two concurrent corrections; a log change between the gate's precheck and this write). Only a
			// genuine head-content hash-mismatch (checkHeadIntegrity, independent of the log) may proceed; anything else --
			// already resolved, or a different conflict entirely (head-ahead-of-log, log-ahead-of-head) -- refuses, so
			// 'correct' can never silently piggyback on the storage layer's own broader conflict-resolved recovery path.
			// Guarded on the transition still being legal from the head's CURRENT status: a TERMINAL head (superseded,
			// withdrawn, completed) must refuse with IllegalTransitionError (nextLifecycle's own check, below) naming
			// THAT as the reason, not a misleading "already resolved" from this block running first.
			if (op === 'correct' && LIFECYCLE_TABLE['correct'].from.includes(head.lifecycle.status)) {
				const ownIntegrity = checkHeadIntegrity({ description: head.description, payload: head.payload, lifecycle: head.lifecycle });
				if (ownIntegrity.ok) {
					throw new LifecycleConflictError(id, 'head-changed-after-stage', `${id} no longer has a hash-mismatch -- a concurrent correction already resolved it`);
				}
				// checkIntegrity short-circuits to checkHeadIntegrity's own verdict the moment the head's OWN hash fails
				// (lifecycle.ts's own checkIntegrity: "if (!own.ok) return own"), so it never reaches its log-tail
				// comparison here -- it CANNOT tell a pure head-content hash-mismatch apart from one that is ALSO
				// independently out of step with the log (the exact gap code review finding 4 found: a stale-hash head
				// whose log tail claims a later revision silently advanced the head to that revision via the storage
				// layer's own 'conflict-resolved' recovery path, something 'correct' never promises and never should).
				// A direct, independent comparison against the log's own last revision-bearing entry closes it: 'correct'
				// may proceed ONLY when the head and log already agree on the revision NUMBER -- just the hash is stale.
				const tail = [...changeLog].reverse().find(e => e.revision !== undefined);
				if (tail?.revision !== undefined && tail.revision.number !== head.lifecycle.revision.number) {
					throw new LifecycleConflictError(
						id, tail.revision.number > head.lifecycle.revision.number ? 'log-ahead-of-head' : 'head-ahead-of-log',
						`${id}'s log (revision ${tail.revision.number}) and head (revision ${head.lifecycle.revision.number}) disagree independently of the hash-mismatch -- 'correct' only resolves a pure head-content hash-mismatch, never a log/head revision disagreement; the existing adoption path (an ordinary approve/review/complete) handles that`,
					);
				}
				// Equal revision NUMBERS do not, on their own, say the head and log agree on WHICH content that revision
				// was: the log's own recorded hash for its last entry is the log's independent claim about the head's
				// identity at that revision, kept regardless of what the head's CURRENT (possibly also tampered)
				// contentHash field says. A head whose own hash disagrees with real content, AND whose stored hash also
				// disagrees with what the log itself recorded for the same revision number, is corrupted in a way
				// 'correct' was never meant to paper over by re-stamping the hash of whatever body happens to be there.
				if (tail?.revision !== undefined && tail.revision.contentHash !== '' && tail.revision.contentHash !== head.lifecycle.revision.contentHash) {
					throw new LifecycleConflictError(id, 'hash-mismatch', `${id}'s log (revision ${tail.revision.number}) recorded a different contentHash for its own entry than the head's current stored value -- the head's identity disagrees with the log independently of its content hash-mismatch, not what 'correct' resolves`);
				}
			}

			if (op === 'complete') {
				const done = this.standingCompletion(changeLog);
				if (done !== undefined && head.lifecycle.status === 'completed') { standing = { lifecycle: head.lifecycle, entry: done }; return undefined; }
				if (isUnit && (await rollUp(id, this.reader, evidence)) !== 'completed') {
					throw new IllegalTransitionError(`${id} cannot be completed: its completion condition is not met`);
				}
			}
			if (op === 'reopen' && isUnit) await this.checkParentOpen(id);
   if(op==='approve'&&key&&['DEF','HLD','LLD'].includes(key.kind)){
    if(['approved','in-signoff','signed-off','completed'].includes(head.lifecycle.status)&&head.lifecycle.approval?.revision===head.lifecycle.revision.number){
     const prior=[...changeLog].reverse().find(e=>e.operation==='approve'&&e.revision?.number===head.lifecycle.revision.number);
     if(prior){standing={lifecycle:head.lifecycle,entry:prior};return undefined;}
    }
   }

			// The unit's own transition is validated before any member is touched, so a refusal leaves everything as it was.
			// A unit is completed by its roll-up, which stands in for the approval a record needs, so it may start from any open status.
			const cascade = op === 'complete' && isUnit;
			const lifecycle = nextLifecycle(head, op, by, this.at(), cascade ? { ...detail, cascade } : detail);
			if (adoption !== undefined) await this.adopt(id, adoption);

			let members: string[] = [];
			if (isUnit && key !== undefined && key.kind !== 'TASK' && (op === 'complete' || op === 'reopen')) {
				members = await unitMembers(id, this.reader);
			}
			let outcome: WriteOptions['outcome'];
			if (op === 'complete') {
				for (const member of members) await this.completeMember(member, id, by);
				outcome = { result: 'completed', summary: 'completed' };
			} else if (op === 'reopen') {
				for (const member of members) await this.reopenMember(member, id, by);
			} else if (op === 'approve' && detail.defer !== undefined) {
				// a deferral and an override can ride on one approval; the deferral is what the entry must say
				outcome = { result: 'deferred', summary: detail.defer.reason, ...(detail.override !== undefined ? { data: { override: detail.override.reason } } : {}) };
			} else if ((op === 'approve' || op === 'record-override') && detail.override !== undefined) {
				outcome = { result: 'override', summary: detail.override.reason };
			} else if (op === 'resume') {
				outcome = { result: 'resumed', summary: detail.reason ?? 'the deferred bugfix chain was resumed' };
			} else if (op === 'supersede' && detail.reason !== undefined && detail.supersededBy !== undefined) {
				outcome = { result: 'superseded', summary: detail.reason, data: { supersededBy: detail.supersededBy.entityId } };
			} else if ((op === 'reject' || op === 'ack-stale' || op === 'withdraw') && detail.reason !== undefined) {
				// the reason is the whole point of the entry: the head keeps no copy of it
				outcome = { result: op === 'reject' ? 'rejected' : op === 'ack-stale' ? 'acknowledged' : 'withdrawn', summary: detail.reason };
			} else if (op === 'review' && detail.review !== undefined) {
				const counts = detail.review.counts;
				outcome = { result: detail.review.verdict, summary: `reviewed by the ${detail.review.party}: ${detail.review.verdict}`, data: { counts } };
			} else if (op === 'correct') {
				// Marks this write as resolving the storage layer's own, unconditional prior-head integrity check
				// (store.ts's writeUnlocked, independent of INTEGRITY_CHECKED above) -- without result:'conflict-resolved'
				// that check refuses ANY write to a head whose stored hash already disagrees with its own content,
				// which is exactly the state 'correct' exists to repair.
				outcome = { result: 'conflict-resolved', summary: detail.reason ?? "reconciled a stale revision.contentHash with the artifact's current content" };
			}

			written = lifecycle;
			const superseding = op === 'supersede' ? detail.supersededBy : undefined;
			const references = superseding === undefined || head.references.some(ref =>
				ref.entityId === superseding.entityId && ref.type === superseding.type && ref.relation === superseding.relation)
				? head.references : [...head.references, superseding];
			return {
				next: { ...head, references, lifecycle },
				options: {
					operation: op,
					...(cascade ? { cascade } : {}),
					...(outcome !== undefined ? { outcome } : {}),
					...(detail.request !== undefined ? { references: [detail.request] } :
						superseding !== undefined ? { references: [superseding] } : {}),
					// store.ts's own writeUnlocked refuses the write when the head on disk no longer hashes to
					// this (checked against the bytes writeUnlocked itself reads, inside the SAME per-artifact
					// lock this callback is already running under) -- closing the window between the gate's
					// earlier, unlocked read and this write (code review round 2 finding 2).
					...(bound !== undefined ? { expectedHeadHash: bound } : {}),
				},
			};
		}, early);

		if (standing !== undefined) return { ...standing, recorded: false };
		if (entry !== undefined && written !== undefined) {
			// the store reconciles the revision on the way in; the entry carries the number and hash it stored
			const stored = entry.revision === undefined ? written : { ...written, revision: { ...written.revision, ...entry.revision } };
			return { lifecycle: stored, entry, recorded: true };
		}
		// the write appended nothing (the head already was what the operation makes it): answer from the stored head and log
		const stored = await store.readWithHistory(id);
		const last = stored.changeLog[stored.changeLog.length - 1];
		if (last === undefined) throw new IllegalTransitionError(`${id} has no change log entry after ${op}`);
		return { lifecycle: stored.lifecycle, entry: last, recorded: true };
	}

	/**
	 * Starting at `id`, complete every unit whose roll-up is true: a Task, then its Story, then its Epic. A unit whose roll-up is
	 * not true is left alone and stops the walk; so does a unit with no head. Answers the ids completed by this call.
	 */
	async completeIfRolledUp(id: string, by: Actor, ctx: EvidenceContext = {}): Promise<{ completed: string[] }> {
		const evidence = this.evidenceFor(ctx);
		const completed: string[] = [];
		let next: string | undefined = id;
		while (next !== undefined) {
			const key = ArtifactIds.parse(next);
			if (key === undefined) throw new IllegalTransitionError(`'${next}' is not an artifact id`);
			if ((await rollUp(next, this.reader, evidence)) !== 'completed') break;
			const status = await this.reader.statusOf(next);
			if (status === undefined || status === 'withdrawn' || status === 'superseded') break;
			if (status !== 'completed') {
				if ((await ctx.holds?.(next)) === true) break;
				const result = await this.apply(next, 'complete', by, {}, ctx);
				if (result.recorded) completed.push(next);
			}
			const parent = ArtifactIds.parentOf(key);
			next = parent === undefined ? undefined : ArtifactIds.make(parent);
		}
		return { completed };
	}

	/**
	 * The status of a head and whether it and its log agree (the full check, against the last revision-bearing entry);
	 * undefined when there is no head. With `adoptable`, a head that apply would adopt (see adoptionOf) counts as agreeing.
	 */
	async inspect(id: string, opts: { readonly adoptable?: boolean | undefined } = {}): Promise<{ readonly status: Status; readonly integrity: Integrity; readonly lifecycle: Lifecycle } | undefined> {
		try {
			await this.deps.store.finishPending(id);
			const stored = await this.deps.store.readWithHistory(id);
			let integrity = checkIntegrity({ description: stored.description, payload: stored.payload, lifecycle: stored.lifecycle }, stored.changeLog);
			// For a caller that is about to approve, review or complete: a head a raw writer moved past its log is not a conflict,
			// because apply logs it first. Nothing is logged here; a reader that does not ask keeps the strict answer.
			if (opts.adoptable === true && !integrity.ok && integrity.reason === 'head-ahead-of-log' && this.adoptionOf(stored, stored.changeLog) !== undefined) integrity = { ok: true };
			return { status: stored.lifecycle.status, integrity, lifecycle: stored.lifecycle };
		} catch (err) {
			if (err instanceof ArtifactNotFoundError) return undefined;
			throw err;
		}
	}

	/**
	 * Replace the content (body and citations) of a stored artifact, through the store: the change is staged, logged with its
	 * revision and applied under the per-artifact queue, and a content change returns a non-terminal head to draft. For the
	 * writers (the BUILD record hook, the review auto-fix, the round records) that used to rewrite a head behind the store's back.
	 * `outcome` and `references` ride on the change log entry. With `create`, a missing head is created through the store, so the
	 * first round of a record is logged like every later one.
	 */
	async updateContent(id: string, by: Actor, payload: HeadPayload, opts: ContentWriteOptions = {}): Promise<boolean> {
		const options = { operation: 'update' as const, ...(opts.outcome !== undefined ? { outcome: opts.outcome } : {}), ...(opts.references !== undefined ? { references: opts.references } : {}), ...(opts.addresses !== undefined ? { addresses: opts.addresses } : {}) };
		try {
			return await this.deps.store.update(id, by, current => {
				const { changeLog: _log, ...head } = current;
				const stale = head.lifecycle.stale;
				// An unflagged record is written as before, identical content included (its change-log entry carries the outcome).
				if (stale === undefined) return { next: { ...head, payload }, options };
				// On a drift-flagged record, canonically identical content (key order and formatting aside) is no update:
				// nothing is written and the flag stays. A content change resolves the flag (sc4 DriftResolution 'updated').
				if (contentHash(head.description, head.payload) === contentHash(head.description, payload)) return undefined;
				const { stale: _cleared, ...lifecycle } = head.lifecycle;
				const driftResolution = { flaggedArtifactId: id, resolution: 'updated' as const, resolvedAt: this.at(), cleared: stale };
				const outcome = opts.outcome !== undefined
					? { ...opts.outcome, data: { ...(isPlainObject(opts.outcome.data) ? opts.outcome.data : opts.outcome.data !== undefined ? { value: opts.outcome.data } : {}), driftResolution } }
					: { result: 'updated', summary: `drift flag from ${stale.upstream.entityId} cleared by a content update`, data: { driftResolution } };
				return { next: { ...head, lifecycle, payload }, options: { ...options, outcome } };
			}, opts.expectedHeadHash !== undefined ? { expectedHeadHash: opts.expectedHeadHash } : {});
		} catch (err) {
			if (!(err instanceof ArtifactNotFoundError) || opts.create !== true) throw err;
		}
		await this.deps.store.write(
			{ id, description: '', references: [], attachments: [], lifecycle: emptyLifecycle(0), payload },
			by,
			{ ...(opts.outcome !== undefined ? { outcome: opts.outcome } : {}), ...(opts.references !== undefined ? { references: opts.references } : {}) },
		);
		return true;
	}

	/** The members of a unit that are completed now, for a report of a settlement that stopped part-way. */
	async completedMembersOf(id: string): Promise<string[]> {
		const out: string[] = [];
		for (const member of await unitMembers(id, this.reader)) if ((await this.reader.statusOf(member)) === 'completed') out.push(member);
		return out;
	}

	/** In a sentence, why a unit is not completed: a signoff hold, the BUILD, the review or its Tasks. */
	async holdReason(id: string, ctx: EvidenceContext = {}): Promise<string> {
		const key = ArtifactIds.parse(id);
		if (key === undefined) return `${id} is not an artifact id`;
		if ((await ctx.holds?.(id)) === true) return `${id} is waiting for its signoff`;
		if (key.kind !== 'STORY' || key.story === undefined) return `${id} is waiting for its Stories`;
		const evidence = this.evidenceFor(ctx);
		if (!(await evidence.storyBuildApproved(key.epicHash, key.story))) return `${id} is waiting for its BUILD approval`;
		const holds = await storyTaskHolds(id, key.epicHash, key.story, this.reader, evidence);
		if (holds.notCreated) return `${id} is held: its Task set is not finished for the current plan`;
		if (holds.tasks.length > 0) return `${id} is held by ${holds.tasks.join(', ')}: the latest build round did not pass`;
		return `${id} is not completed`;
	}

	private evidenceFor(ctx: EvidenceContext): CompletionEvidence {
		return typeof this.deps.evidence === 'function' ? this.deps.evidence(ctx) : this.deps.evidence;
	}

	/**
	 * The entry that logs a head a raw writer moved past its log, or undefined when the head is not such a head. The check of
	 * the head's own hash has passed by the time this is asked (checkIntegrity answers hash-mismatch first), so the head is
	 * adopted only when its content differs from the last logged revision: a revision number raised by hand, or content put
	 * back to what was logged, is not a raw write and stays refused.
	 */
	private adoptionOf(head: { readonly lifecycle: Lifecycle }, changeLog: readonly ChangeLogEntry[], op: Operation = 'approve'): ChangeLogEntry | undefined {
		const tail = [...changeLog].reverse().find(e => e.revision !== undefined);
		const revision = head.lifecycle.revision;
		if (tail?.revision === undefined || tail.revision.contentHash === revision.contentHash) return undefined;
		// The log is ordered by timestamp, then id, and the operation is stamped after this call: so the entry is dated a
		// millisecond before now but never before the entry it follows, and its id sorts ahead of any other entry of the same instant.
		const now = Date.parse(this.at());
		const after = Date.parse(tail.timestamp);
		const timestamp = new Date(Number.isNaN(after) ? now : Math.max(after + 1, now - 1)).toISOString();
		return {
			id: `0000${randomUUID().replace(/-/g, '').slice(4)}`,
			actor: SYSTEM_ACTOR,
			timestamp,
			operation: 'update',
			revision: { number: revision.number, contentHash: revision.contentHash },
			outcome: { result: 'adopted', summary: ADOPTING_WHEN_BOUND.includes(op) ? 'a content change written outside the store was logged when the head was ended' : 'a content change written outside the store was logged when the head was approved, reviewed or completed' },
		};
	}

	/** Append the adopted entry; the caller holds the artifact's queue, so no write of the store comes between it and the operation. */
	private async adopt(id: string, entry: ChangeLogEntry): Promise<void> {
		await this.deps.store.history.appendLog(id, entry);
		log.info({ id, revision: entry.revision?.number }, 'adopted a content change written outside the store');
	}

	private at(): string { return (this.deps.now ?? (() => new Date()))().toISOString(); }

	/** The last complete entry that no later reopen undid. */
	private standingCompletion(changeLog: readonly ChangeLogEntry[]): ChangeLogEntry | undefined {
		for (let i = changeLog.length - 1; i >= 0; i--) {
			const e = changeLog[i];
			if (e?.operation === 'reopen') return undefined;
			if (e?.operation === 'complete') return e;
		}
		return undefined;
	}


	/** Complete one member with its unit; a member with no head or already terminal is skipped. */
	private async completeMember(member: string, unit: string, by: Actor): Promise<void> {
		await this.deps.store.update(member, by, async current => {
			if (['completed', 'withdrawn', 'superseded'].includes(current.lifecycle.status)) return undefined;
			const { changeLog, ...head } = current;
			// A member is held to the same check as the unit: its head and its log have to agree before it is frozen.
			const integrity = checkIntegrity({ description: head.description, payload: head.payload, lifecycle: head.lifecycle }, changeLog);
			const adoption = !integrity.ok && integrity.reason === 'head-ahead-of-log' ? this.adoptionOf(head, changeLog) : undefined;
			if (!integrity.ok && adoption === undefined) throw new LifecycleConflictError(member, integrity.reason);
			const lifecycle = nextLifecycle(head, 'complete', by, this.at(), { cascade: true });
			if (adoption !== undefined) await this.adopt(member, adoption);
			return {
				next: { ...head, lifecycle },
				options: { operation: 'complete', cascade: true, outcome: { result: 'completed', summary: `completed with ${unit}`, data: { frozenBy: unit } } },
			};
		}).catch(err => { if (err instanceof ArtifactNotFoundError) return false; throw err; });
	}

	/** Reopen a member that the completion of `unit` froze. */
	private async reopenMember(member: string, unit: string, by: Actor): Promise<void> {
		await this.deps.store.update(member, by, current => {
			if (current.lifecycle.status !== 'completed') return undefined;
			const last = [...current.changeLog].reverse().find(e => e.operation === 'complete' || e.operation === 'reopen');
			const data = last?.operation === 'complete' ? last.outcome?.data : undefined;
			if (typeof data !== 'object' || data === null || (data as { frozenBy?: unknown }).frozenBy !== unit) return undefined;
			const { changeLog: _log, ...head } = current;
			return {
				next: { ...head, lifecycle: nextLifecycle(head, 'reopen', by, this.at()) },
				options: { operation: 'reopen', outcome: { result: 'reopened', summary: `reopened with ${unit}` } },
			};
		}).catch(err => { if (err instanceof ArtifactNotFoundError) return false; throw err; });
	}

	/** A unit cannot be reopened while the unit above it is completed. */
	private async checkParentOpen(id: string): Promise<void> {
		const key = ArtifactIds.parse(id);
		const parent = key === undefined ? undefined : ArtifactIds.parentOf(key);
		if (parent === undefined) return;
		const parentId = ArtifactIds.make(parent);
		if ((await this.reader.statusOf(parentId)) === 'completed') {
			log.warn({ id, parent: parentId }, 'reopen refused: the parent is completed');
			throw new IllegalTransitionError(`${id} cannot be reopened while ${parentId} is completed`);
		}
	}
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
	return typeof v === 'object' && v !== null && !Array.isArray(v);
}

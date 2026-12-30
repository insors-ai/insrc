/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * HLD amendment types — Phase E.
 *
 * Mirrors `docs/plans/workflow-design.md` §11.2. Every amendment is a
 * self-contained, mechanically-appliable delta to the base HLD.
 * Ten shapes, each with its own invariants enforced by the applier.
 *
 * Amendments are IMMUTABLE once written. A rejected amendment
 * never gets reused; the downstream step must re-propose with a
 * new id.
 */

import type { Citation } from '../types.js';

// ---------------------------------------------------------------------------
// Field / method specs used by shared-contract amendments
// ---------------------------------------------------------------------------

/** Type-level field spec (matches the interface-sketch grammar). */
export interface FieldSpec {
	readonly name:     string;
	readonly type:     string;
	readonly optional: boolean;
	readonly purpose:  string;
}

/** Type-level method spec — signature only, no body. */
export interface MethodSpec {
	readonly name:      string;
	readonly signature: string;                     // TS signature or equivalent; NO body
	readonly purpose:   string;
}

// ---------------------------------------------------------------------------
// Amendment union
// ---------------------------------------------------------------------------

export type Amendment =
	| SharedContractFieldAdd
	| SharedContractFieldRemove
	| SharedContractRename
	| SharedContractMethodAdd
	| StoryBoundaryReassignOwnership
	| StoryBoundaryAddConsumer
	| StoryBoundaryAddStory
	| NonFunctionalRetarget
	| RolloutReorder
	| RolloutSplitPhase
	| RolloutMergePhases
	| DefinitionSupersede;

// ---------------------------------------------------------------------------
// sharedContract.*
// ---------------------------------------------------------------------------

export interface SharedContractFieldAdd {
	readonly type:       'sharedContract.fieldAdd';
	readonly contractId: string;
	readonly field:      FieldSpec;
	readonly breaking:   false;                     // always additive; enforced
}

export interface SharedContractFieldRemove {
	readonly type:         'sharedContract.fieldRemove';
	readonly contractId:   string;
	readonly fieldName:    string;
	readonly breaking:     true;
	readonly migrationCue: string;                  // required
}

export interface SharedContractRename {
	readonly type:         'sharedContract.rename';
	readonly contractId:   string;
	readonly oldName:      string;
	readonly newName:      string;
	readonly breaking:     true;
	readonly migrationCue: string;
}

export interface SharedContractMethodAdd {
	readonly type:       'sharedContract.methodAdd';
	readonly contractId: string;
	readonly method:     MethodSpec;
}

// ---------------------------------------------------------------------------
// storyBoundary.*
// ---------------------------------------------------------------------------

export interface StoryBoundaryReassignOwnership {
	readonly type:       'storyBoundary.reassignOwnership';
	readonly contractId: string;
	readonly oldOwner:   string;                    // story id
	readonly newOwner:   string;                    // story id
	readonly rationale:  string;
}

export interface StoryBoundaryAddConsumer {
	readonly type:       'storyBoundary.addConsumer';
	readonly contractId: string;
	readonly consumer:   string;                    // story id
	// Framework checks the consumer's Story has a dependsOn edge
	// to the owner; if not, this amendment implicitly adds the
	// edge (recorded in AmendmentRecord.sideEffects).
}

/** Adds a brand-new Story's boundary to the HLD — the escape hatch for
 *  extending an approved Epic with a new Story WITHOUT re-running the HLD
 *  (design/§12 open question). Proposed by the `define` workflow's extend
 *  branch; once approved, the effective HLD carries the boundary so
 *  `design.story` can produce the LLD. The Story is added to the Define's
 *  `body.stories` separately (see `appendStoryToDefine`). */
export interface StoryBoundaryAddStory {
	readonly type:      'storyBoundary.addStory';
	readonly storyId:   string;
	readonly owns?:     readonly string[];          // shared-contract ids this Story owns (usually none)
	readonly depends?:  readonly string[];          // shared-contract ids it consumes
	readonly internal:  string;                     // one-line "what's private to this Story"
}

// ---------------------------------------------------------------------------
// nonFunctional
// ---------------------------------------------------------------------------

export interface NonFunctionalRetarget {
	readonly type:      'nonFunctional.retarget';
	readonly property:  'performance' | 'security' | 'observability' | 'durability';
	readonly oldTarget: string;
	readonly newTarget: string;
	readonly rationale: string;
}

// ---------------------------------------------------------------------------
// rollout.*
// ---------------------------------------------------------------------------

export interface RolloutReorder {
	readonly type:          'rollout.reorder';
	readonly newPhaseOrder: readonly string[];      // phase NAMES in new order
}

export interface RolloutSplitPhase {
	readonly type:       'rollout.splitPhase';
	readonly phase:      string;                    // phase name to split
	readonly newPhases:  readonly {
		readonly name:            string;
		readonly includesStories: readonly string[];
	}[];
	// Framework verifies the union of includesStories equals the
	// original phase's stories.
}

export interface RolloutMergePhases {
	readonly type:     'rollout.mergePhases';
	readonly phases:   readonly string[];           // phase names to merge
	readonly newPhase: { readonly name: string };
}

// ---------------------------------------------------------------------------
// definition.* (Story e1bfe4a4 s6): a note on the approved Define, never applied to the HLD
// ---------------------------------------------------------------------------

/** The Define item a note rewords or retires. */
export type DefinitionTarget =
	| { readonly kind: 'constraint'; readonly constraintId: string; readonly storyId?: string | undefined }
	| { readonly kind: 'criterion'; readonly storyId: string; readonly criterionId: string };

/** What the note does to its item. */
export type DefinitionEffect =
	| { readonly kind: 'replaced'; readonly text: string }
	| { readonly kind: 'retired' };

export interface DefinitionSupersede {
	readonly type:            'definition.supersede';
	readonly target:          DefinitionTarget;
	readonly effect:          DefinitionEffect;
	readonly reason:          string;
	readonly decidingRecord?: string | undefined;
	/** The item's stored wording when the note was proposed, so a later Define revision that rewords the item is told
	 *  apart from one that leaves it as it was. Absent on notes proposed before it was recorded. */
	readonly originalText?:   string | undefined;
}

// ---------------------------------------------------------------------------
// On-disk record
// ---------------------------------------------------------------------------

export type AmendmentStatus = 'pending' | 'approved' | 'rejected';

export interface AmendmentSideEffects {
	readonly addedStoryDependencies?: readonly { readonly from: string; readonly to: string }[];
}

/**
 * An amendment as the system reads it: a view of its head (see store.ts). The proposal fields come from the head's body; `status`,
 * `approvedAt` and `approvedBy` are the head's lifecycle, and the rejection time and reason are the 'reject' entry of its log.
 */
export interface AmendmentRecord {
	readonly id:           string;                  // 'AMD-<epicHash>-<n>'
	readonly epicHash:     string;                  // canonical Epic hash
	readonly epicSlug:     string;                  // display slug (from Define)
	readonly hldBaseRunId: string;                  // base HLD this applies to; '' for a definition note
	/** A definition note's base: the content hash of the approved Define it was proposed against. Absent for every HLD kind. */
	readonly definitionBaseHash?: string | undefined;
	readonly amendment:    Amendment;
	readonly rationale:    string;
	readonly citations:    readonly Citation[];
	readonly proposedBy: {
		readonly workflow: string;
		readonly runId:    string;
		readonly storyId?: string;
		readonly stepId:   string;
	};
	readonly sideEffects?: AmendmentSideEffects;
	readonly proposedAt:   string;
	readonly status:       AmendmentStatus;
	readonly approvedAt?:  string;
	readonly approvedBy?:  string;
	/** Approved with targeted drift flags (Story e1bfe4a4 s3): its altered LLDs were flagged, so the hash staleness check skips it. */
	readonly driftTargeted?: boolean;
	readonly rejectedAt?:  string;
	readonly rejectedReason?: string;
}

// ---------------------------------------------------------------------------
// Runtime type guards
// ---------------------------------------------------------------------------

const AMENDMENT_TYPES = new Set<Amendment['type']>([
	'sharedContract.fieldAdd',
	'sharedContract.fieldRemove',
	'sharedContract.rename',
	'sharedContract.methodAdd',
	'storyBoundary.reassignOwnership',
	'storyBoundary.addConsumer',
	'storyBoundary.addStory',
	'nonFunctional.retarget',
	'rollout.reorder',
	'rollout.splitPhase',
	'rollout.mergePhases',
	'definition.supersede',
]);

export function isAmendment(v: unknown): v is Amendment {
	if (typeof v !== 'object' || v === null) return false;
	const r = v as Record<string, unknown>;
	if (typeof r['type'] !== 'string' || !AMENDMENT_TYPES.has(r['type'] as Amendment['type'])) return false;
	return r['type'] !== 'definition.supersede' || isDefinitionSupersede(r);
}

/** True for an amendment that is a definition note rather than an HLD delta. */
export function isDefinitionNote(a: Amendment): a is DefinitionSupersede {
	return a.type === 'definition.supersede';
}

const nonBlank = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';

function isDefinitionSupersede(r: Record<string, unknown>): boolean {
	const t = r['target'];
	if (typeof t !== 'object' || t === null) return false;
	const target = t as Record<string, unknown>;
	if (target['kind'] === 'constraint') {
		if (!nonBlank(target['constraintId'])) return false;
		if (target['storyId'] !== undefined && !nonBlank(target['storyId'])) return false;
	} else if (target['kind'] === 'criterion') {
		if (!nonBlank(target['storyId']) || !nonBlank(target['criterionId'])) return false;
	} else return false;
	const e = r['effect'];
	if (typeof e !== 'object' || e === null) return false;
	const effect = e as Record<string, unknown>;
	if (effect['kind'] === 'replaced') { if (!nonBlank(effect['text'])) return false; }
	else if (effect['kind'] !== 'retired') return false;
	if (!nonBlank(r['reason'])) return false;
	if (r['originalText'] !== undefined && typeof r['originalText'] !== 'string') return false;
	return r['decidingRecord'] === undefined || nonBlank(r['decidingRecord']);
}

export function isAmendmentRecord(v: unknown): v is AmendmentRecord {
	if (typeof v !== 'object' || v === null) return false;
	const r = v as Record<string, unknown>;
	if (typeof r['id']           !== 'string') return false;
	if (typeof r['epicHash']     !== 'string') return false;
	if (typeof r['epicSlug']     !== 'string') return false;
	if (typeof r['hldBaseRunId'] !== 'string') return false;
	if (!isAmendment(r['amendment']))          return false;
	if (typeof r['rationale']    !== 'string') return false;
	if (!Array.isArray(r['citations']))        return false;
	if (typeof r['proposedBy']   !== 'object' || r['proposedBy']   === null) return false;
	if (typeof r['proposedAt']   !== 'string') return false;
	if (typeof r['status']       !== 'string') return false;
	// Exactly one base: a definition note has no HLD base and a Define base; every HLD kind the reverse.
	const note = (r['amendment'] as Amendment).type === 'definition.supersede';
	const defBase = r['definitionBaseHash'];
	if (note) return r['hldBaseRunId'] === '' && nonBlank(defBase);
	return r['hldBaseRunId'] !== '' && defBase === undefined;
}

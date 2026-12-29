/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Definition notes (Story e1bfe4a4 s6): a pending `definition.supersede` amendment that rewords or
 * retires one constraint or acceptance criterion of an approved Define, with a reason. The Define's
 * stored text never changes; approved notes are shown beside it by the readers. A note is never
 * applied to the HLD (see approvedInApplyOrder).
 */

import { existsSync, readFileSync } from 'node:fs';

import { ArtifactIds } from '../artifact-ids.js';
import { approvalStateOf } from '../artifact-core/approval-view.js';
import { decodeArtifactHead } from '../artifact-core/decode.js';
import type { DecodedHead } from '../artifact-core/decode.js';
import { contentHash } from '../artifact-core/lifecycle.js';
import { isDefineBody } from '../artifacts/define.js';
import type { DefineBody } from '../artifacts/define.js';
import { artifactJsonPath, defineArtifactId } from '../storage.js';
import { nextAmendmentId, proposeAmendment } from './store.js';
import type { AmendmentDecisionOptions } from './store.js';
import type { AmendmentRecord, DefinitionEffect, DefinitionTarget } from './types.js';

export interface DefinitionNoteInput {
	readonly epicHash:        string;
	readonly target:          DefinitionTarget;
	readonly effect:          DefinitionEffect;
	readonly reason:          string;
	readonly decidingRecord?: string | undefined;
	readonly proposedBy:      AmendmentRecord['proposedBy'];
	/** Why the note is wanted, kept as the amendment's rationale; defaults to the reason. */
	readonly rationale?:      string | undefined;
}

export type DefinitionNoteRefusal = 'definition-not-approved' | 'definition-target-absent' | 'invalid-definition-note';

export type ProposeDefinitionNoteResult =
	| { readonly amendmentId: string }
	| { readonly error: DefinitionNoteRefusal; readonly detail: string };

const blank = (v: unknown): boolean => typeof v !== 'string' || v.trim() === '';

/** The field an input fails on, or undefined when it is well formed. Reads nothing. */
function invalidField(input: DefinitionNoteInput): string | undefined {
	if (blank(input.epicHash)) return 'epicHash is blank';
	const t = input.target as unknown as Record<string, unknown> | null;
	if (typeof t !== 'object' || t === null) return 'target is missing';
	if (t['kind'] === 'constraint') {
		if (blank(t['constraintId'])) return 'target.constraintId is blank';
		if (t['storyId'] !== undefined && blank(t['storyId'])) return 'target.storyId is blank';
	} else if (t['kind'] === 'criterion') {
		if (blank(t['storyId'])) return 'target.storyId is blank';
		if (blank(t['criterionId'])) return 'target.criterionId is blank';
	} else return `target.kind must be 'constraint' or 'criterion'`;
	const e = input.effect as unknown as Record<string, unknown> | null;
	if (typeof e !== 'object' || e === null) return 'effect is missing';
	if (e['kind'] === 'replaced') { if (blank(e['text'])) return 'effect.text (the replacement wording) is blank'; }
	else if (e['kind'] !== 'retired') return `effect.kind must be 'replaced' or 'retired'`;
	if (blank(input.reason)) return 'reason is blank';
	if (input.decidingRecord !== undefined && ArtifactIds.parse(input.decidingRecord) === undefined) {
		return `decidingRecord '${input.decidingRecord}' is not an artifact id`;
	}
	return undefined;
}

/** Where the target was looked for and not found, or undefined when the approved Define has it. */
function absentTarget(body: DefineBody, target: DefinitionTarget): string | undefined {
	if (target.kind === 'constraint' && target.storyId === undefined) {
		return body.constraints.some(c => c.id === target.constraintId)
			? undefined
			: `constraint '${target.constraintId}' is not among the Define's constraints`;
	}
	const story = body.stories.find(s => s.id === target.storyId);
	if (story === undefined) return `Story '${target.storyId}' is not in the Define`;
	if (target.kind === 'constraint') {
		return (story.localConstraints ?? []).some(c => c.id === target.constraintId)
			? undefined
			: `constraint '${target.constraintId}' is not among Story ${story.id}'s local constraints`;
	}
	return story.acceptanceCriteria.some(ac => ac.id === target.criterionId)
		? undefined
		: `criterion '${target.criterionId}' is not among Story ${story.id}'s acceptance criteria`;
}

/** Proposals per repository run one at a time, so two at once never allocate the same AMD id. */
const proposalQueues = new Map<string, Promise<unknown>>();

function serialized<T>(repoPath: string, work: () => Promise<T>): Promise<T> {
	const prior = proposalQueues.get(repoPath) ?? Promise.resolve();
	const next = prior.then(work, work);
	const tail = next.catch(() => undefined);
	proposalQueues.set(repoPath, tail);
	void tail.then(() => { if (proposalQueues.get(repoPath) === tail) proposalQueues.delete(repoPath); });
	return next;
}

/**
 * Propose a definition note: check the input, that the Epic's Define is approved and that the target is in it,
 * then write one pending AMD whose base is the approved Define's content hash. Every refusal writes nothing.
 */
export async function proposeDefinitionAmendment(
	repoPath: string,
	input:    DefinitionNoteInput,
	opts?:    AmendmentDecisionOptions,
): Promise<ProposeDefinitionNoteResult> {
	return serialized(repoPath, () => proposeNow(repoPath, input, opts));
}

async function proposeNow(repoPath: string, input: DefinitionNoteInput, opts: AmendmentDecisionOptions | undefined): Promise<ProposeDefinitionNoteResult> {
	const invalid = invalidField(input);
	if (invalid !== undefined) return { error: 'invalid-definition-note', detail: invalid };

	let path: string;
	try { path = artifactJsonPath(repoPath, defineArtifactId(input.epicHash)); }
	catch { return { error: 'invalid-definition-note', detail: `epicHash '${input.epicHash}' is not an Epic hash` }; }
	if (!existsSync(path)) return { error: 'definition-not-approved', detail: `Epic ${input.epicHash} has no Define` };
	// the canonical head decoder: a head the rest of insrc would refuse to read is refused here too
	let decoded: DecodedHead;
	try { decoded = decodeArtifactHead(defineArtifactId(input.epicHash), readFileSync(path, 'utf8')); }
	catch (err) { return { error: 'definition-not-approved', detail: `the Define of Epic ${input.epicHash} cannot be read: ${err instanceof Error ? err.message : String(err)}` }; }
	const define = { meta: decoded.head.meta as Record<string, unknown>, body: decoded.head.body as unknown };
	if (!isDefineBody(define.body)) {
		return { error: 'definition-not-approved', detail: `the Define of Epic ${input.epicHash} is not a readable Define` };
	}
	const body: DefineBody = define.body;
	const lifecycle = decoded.artifact.lifecycle;
	const state = approvalStateOf(define.meta);
	if (state !== 'approved' || lifecycle.approval === undefined) {
		return { error: 'definition-not-approved', detail: `the Define of Epic ${input.epicHash} is ${state === 'approved' ? 'marked approved with no approval record' : state}; a note can only qualify an approved Define` };
	}
	// the hash of the approved content itself (what its lifecycle revision records for an intact head)
	const baseHash = contentHash(decoded.artifact.description, decoded.artifact.payload);
	const approvedHash = lifecycle.revision.contentHash;
	if (approvedHash === '') {
		return { error: 'definition-not-approved', detail: `the Define of Epic ${input.epicHash} records no approved revision hash to note against` };
	}
	if (lifecycle.approval.revision !== lifecycle.revision.number) {
		return { error: 'definition-not-approved', detail: `the Define of Epic ${input.epicHash} is at revision ${lifecycle.revision.number} but its approval covers revision ${lifecycle.approval.revision}` };
	}
	if (approvedHash !== baseHash) {
		return { error: 'definition-not-approved', detail: `the Define of Epic ${input.epicHash} was changed after its approval; its content no longer matches the approved revision` };
	}

	let absent: string | undefined;
	try { absent = absentTarget(body, input.target); }
	catch { return { error: 'definition-not-approved', detail: `the Define of Epic ${input.epicHash} is not a readable Define` }; }
	if (absent !== undefined) return { error: 'definition-target-absent', detail: absent };

	const id = nextAmendmentId(repoPath, input.epicHash);
	const epicSlug = typeof define.meta['epicSlug'] === 'string' ? define.meta['epicSlug'] : '';
	await proposeAmendment(repoPath, {
		id, epicHash: input.epicHash, epicSlug,
		hldBaseRunId: '', definitionBaseHash: baseHash,
		amendment: {
			type: 'definition.supersede', target: input.target, effect: input.effect, reason: input.reason,
			...(input.decidingRecord !== undefined ? { decidingRecord: input.decidingRecord } : {}),
		},
		rationale: input.rationale !== undefined && input.rationale.trim() !== '' ? input.rationale : input.reason,
		citations: [],
		proposedBy: input.proposedBy,
		proposedAt: new Date().toISOString(),
		status: 'pending',
	}, opts);
	return { amendmentId: id };
}

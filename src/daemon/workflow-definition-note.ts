/**
 * The `workflow.proposeDefinitionNote` handler (Story e1bfe4a4e63b6e95/s6): propose one definition note, a reworded or
 * retired constraint or acceptance criterion of an approved Epic definition, as a pending `definition.supersede`
 * amendment. Proposing never approves: the note is presented with insrc_present and approved with
 * insrc_workflow_approve like any other amendment. The repo gate (its 'modifying' repo-call-audit.ts entry) has already
 * checked `repo` is an absolute, registered repository before this runs.
 */

import { randomUUID } from 'node:crypto';
import { proposeDefinitionAmendment } from '../workflow/amendments/definition-notes.js';
import type { ProposeDefinitionNoteResult } from '../workflow/amendments/definition-notes.js';
import type { DefinitionEffect, DefinitionTarget } from '../workflow/amendments/types.js';

type Invalid = { readonly error: 'invalid-definition-note'; readonly detail: string };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const nonBlank = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
const invalid = (detail: string): Invalid => ({ error: 'invalid-definition-note', detail });

/** The note's target, or why it is not one. Field-level checks (blank ids) stay with proposeDefinitionAmendment. */
function targetOf(v: unknown): DefinitionTarget | string {
	if (!isObject(v)) return '`target` must be an object: {kind:\'constraint\', constraintId, storyId?} or {kind:\'criterion\', storyId, criterionId}';
	if (v['kind'] === 'constraint') {
		return {
			kind: 'constraint',
			constraintId: v['constraintId'] as string,
			...(v['storyId'] !== undefined ? { storyId: v['storyId'] as string } : {}),
		};
	}
	if (v['kind'] === 'criterion') return { kind: 'criterion', storyId: v['storyId'] as string, criterionId: v['criterionId'] as string };
	return '`target.kind` must be \'constraint\' or \'criterion\'';
}

function effectOf(v: unknown): DefinitionEffect | string {
	if (!isObject(v)) return '`effect` must be an object: {kind:\'replaced\', text} or {kind:\'retired\'}';
	if (v['kind'] === 'replaced') return { kind: 'replaced', text: v['text'] as string };
	if (v['kind'] === 'retired') return { kind: 'retired' };
	return '`effect.kind` must be \'replaced\' or \'retired\'';
}

export async function handleWorkflowProposeDefinitionNote(params: unknown): Promise<ProposeDefinitionNoteResult | Invalid> {
	const p = isObject(params) ? params : {};
	if (!nonBlank(p['repo'])) return invalid('`repo` is required');
	if (!nonBlank(p['epicHash'])) return invalid('`epicHash` is required');
	const target = targetOf(p['target']);
	if (typeof target === 'string') return invalid(target);
	const effect = effectOf(p['effect']);
	if (typeof effect === 'string') return invalid(effect);
	if (p['decidingRecord'] !== undefined && typeof p['decidingRecord'] !== 'string') return invalid('`decidingRecord` must be an artifact id');
	return proposeDefinitionAmendment(p['repo'], {
		epicHash: p['epicHash'],
		target,
		effect,
		reason: typeof p['reason'] === 'string' ? p['reason'] : '',
		...(typeof p['decidingRecord'] === 'string' ? { decidingRecord: p['decidingRecord'] } : {}),
		...(nonBlank(p['rationale']) ? { rationale: p['rationale'] } : {}),
		proposedBy: { workflow: 'definition-note', runId: randomUUID(), stepId: 'propose' },
	});
}

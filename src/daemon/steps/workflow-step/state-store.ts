/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Server-side state store for `insrc_workflow_step`.
 *
 * Structurally identical to `daemon/steps/analyze-step/state-store.ts` —
 * same 22-char opaque tokens, same LRU + TTL sweep, same
 * `StateTokenNotFound` semantics, under its own step kind.
 *
 * See docstring in `daemon/steps/analyze-step/state-store.ts` for the full
 * rationale on why we store server-side rather than round-tripping
 * a blob through the outer LLM.
 */

import { getStepStateStore, isStepLookupMiss } from '../../threads/step-state.js';
import { stepLookupMissMessage } from '../step-lookup-messages.js';
import { STATE_VERSION } from './state.js';   // read at call time (state.ts imports this module)
import type { WorkflowStepStatePayload } from './state.js';
import type { RunEntryMeta, UpstreamRevision } from '../../../workflow/team/run-meta.js';

// The entries live in the daemon's shared step-state store (Epic 86197ac6
// s1), kind 'workflow': a run resumes on whichever thread serves the next turn.

export type { RunEntryMeta, UpstreamRevision };

/** What the shared store holds for a run: the payload and the run's meta (its owner and upstream snapshot). */
interface RunEnvelope {
	readonly payload: WorkflowStepStatePayload;
	readonly meta:    RunEntryMeta | undefined;
}

export function saveState(payload: WorkflowStepStatePayload, meta?: RunEntryMeta): Promise<string> {
	const envelope: RunEnvelope = { payload, meta };
	return getStepStateStore().mint('workflow', envelope);
}

export async function loadState(token: string): Promise<WorkflowStepStatePayload> {
	const entry = await getStepStateStore().read<RunEnvelope>('workflow', token);
	if (entry === undefined || isStepLookupMiss(entry)) {
		throw new StateTokenNotFound(stepLookupMissMessage('workflow', token, entry));
	}
	const payload = entry.payload.payload;
	// A run saved by another insrc version (step state survives a daemon restart) is refused, never misread.
	if (payload.version !== STATE_VERSION) throw new StateVersionMismatch('workflow', token, payload.version, STATE_VERSION);
	return payload;
}

export function releaseState(token: string): Promise<void> {
	return getStepStateStore().release('workflow', token);
}

/**
 * Mint the next-turn token for `payload` AND release the superseded
 * `previousToken` in one call — the release-superseded-on-save primitive that
 * keeps an active run to ~1 live entry regardless of turn count (so a long
 * turn-by-turn run never crowds itself out of the LRU cap). Mint-BEFORE-release:
 * the new token is saved first, so a failure never leaves the run with zero live
 * tokens; the previous entry is dropped only when `previousToken` is defined AND
 * distinct from the freshly-minted token (never deletes the just-minted one).
 * `previousToken === undefined` (the first save) behaves exactly like saveState.
 */
export async function replaceState(previousToken: string | undefined, payload: WorkflowStepStatePayload): Promise<string> {
	// The replacement keeps the run's meta (its owner and upstream snapshot).
	const store = getStepStateStore();
	const previous = previousToken !== undefined ? await store.read<RunEnvelope>('workflow', previousToken) : undefined;
	const meta = previous !== undefined && !isStepLookupMiss(previous) ? previous.payload.meta : undefined;
	const envelope: RunEnvelope = { payload, meta };
	return store.update('workflow', previousToken, envelope);
}

/**
 * Every live entry, most recently touched first. Reading the list changes nothing: no entry's expiry moves,
 * and an entry past its time to live is left out (not swept, so the next save does the sweeping as before).
 */
export function listStates(): readonly { token: string; payload: WorkflowStepStatePayload; meta: RunEntryMeta | undefined; touchedAt: number }[] {
	const entries = getStepStateStore().listLocal<RunEnvelope>('workflow');
	return entries.map(e => ({ token: e.token, payload: e.payload.payload, meta: e.payload.meta, touchedAt: e.touchedAt }));
}

export function _clearWorkflowStateStoreForTests(): Promise<void> {
	return getStepStateStore().clearForTests('workflow');
}

export function _workflowStateStoreSize(): Promise<number> {
	return getStepStateStore().sizeForTests('workflow');
}

/** The stored payload was saved by another state version. */
export class StateVersionMismatch extends Error {
	constructor(kind: string, token: string, found: unknown, expected: number) {
		super(`${kind} state token '${token}' was saved by another insrc version (state version ${String(found)}, expected ${expected}). Start the run again with phase='start'.`);
		this.name = 'StateVersionMismatch';
	}
}

export class StateTokenNotFound extends Error {
	constructor(msg: string) {
		super(msg);
		this.name = 'StateTokenNotFound';
	}
}

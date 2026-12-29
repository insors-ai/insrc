/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Epic e1bfe4a4, Story s5: the plain message a step loader gives when its
 * state token is not live. Step state survives a daemon restart, so none of
 * these blames one: a token is finished, expired, or not known to this daemon.
 */

import { getStepStateStore } from '../threads/step-state.js';
import type { StepKind, StepLookupMiss } from '../threads/step-state.js';

const LABEL: Record<StepKind, string> = {
	'analyze':         'analyze state token',
	'workflow':        'workflow state token',
	'security-review': 'security review state token',
};


const START_AGAIN = "Start the run again with phase='start'.";

/** The message for a token that is finished, expired (`miss`) or not known (`undefined`). */
export function stepLookupMissMessage(kind: StepKind, token: string, miss: StepLookupMiss | undefined): string {
	const subject = `${LABEL[kind]} '${token}'`;
	if (miss?.error === 'step-finished') {
		return kind === 'security-review'
			? `${subject} was already used: a confirm_wait token is consumed on its first use. ${START_AGAIN}`
			: `${subject} belongs to a run that has finished: it reached its last turn or was released. ${START_AGAIN}`;
	}
	if (miss?.error === 'step-expired') {
		return `${subject} expired: it went unused for an hour (last used ${miss.touchedAt}). ${START_AGAIN}`;
	}
	return `${subject} is not known to this daemon: it was never issued here, a later turn replaced it (use the token that turn returned), ` +
		`or it was removed because more than ${getStepStateStore().lifecycle(kind).maxEntries} newer runs were held. ${START_AGAIN}`;
}

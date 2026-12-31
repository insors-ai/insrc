/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The markdown page of a Define, HLD or LLD that is written again after it was
 * first synthesized (ISSUE-fed7c7ab804fa445).
 *
 * The core renderers leave out the answers recorded on a record's open
 * questions, so a writer that rewrites a page builds it here. One that calls a
 * core renderer directly drops those answers from the page.
 */

import { renderDefineMarkdown, type DefineArtifact } from './artifacts/define.js';
import { getEffectiveDefinition, notedBody, noteLine, orphanedNotes, replacedByText, targetLabel, type EffectiveDefinition, type ItemNote } from './amendments/effective-definition.js';
import { renderHldMarkdown, type HldArtifact } from './artifacts/hld.js';
import { renderLldMarkdown, type LldArtifact } from './artifacts/lld.js';
import { renderCitationBlock } from './synthesizer.js';
import type { Citation, QuestionResolution } from './types.js';

/** The "## Resolved questions" markdown section appended to an artifact md. */
function renderResolvedQuestionsSection(
	resolutions: Readonly<Record<string, QuestionResolution>>,
): string {
	const entries = Object.entries(resolutions);
	if (entries.length === 0) return '';
	const lines: string[] = ['', '## Resolved questions', ''];
	for (const [id, r] of entries) {
		const decision = r.status === 'ignored'
			? 'left to implementer judgment'
			: r.status === 'deferred'
				? 'deferred for review'
				: (r.choice ?? '(no choice)');
		lines.push(`- \`${id}\` — ${r.question}`);
		lines.push(`  - **${r.status}**: ${decision}${r.rationale ? ` — ${r.rationale}` : ''} _(${r.resolvedAt})_`);
	}
	lines.push('');
	return lines.join('\n');
}

/** The "## Resolved questions" + "## Citations" tail that follows a core render. */
function pageTail(artifact: {
	readonly meta:      { readonly questionResolutions?: Readonly<Record<string, QuestionResolution>> | undefined };
	readonly citations: readonly Citation[];
}): string {
	return renderResolvedQuestionsSection(artifact.meta.questionResolutions ?? {}) + renderCitationBlock(artifact.citations);
}

/**
 * The Define page. A Define carrying approved definition notes (Story e1bfe4a4 s6; see `getEffectiveDefinition`)
 * shows each note beside its item's original text, with its reason and deciding record, and lists notes on items no
 * longer in the Define under "Notes on removed items". With no notes the page is exactly as before.
 */
export function renderDefinePage(define: DefineArtifact | EffectiveDefinition): string {
	const artifact: EffectiveDefinition = define;
	const notes = artifact.definitionNotes ?? [];
	if (notes.length === 0) return renderDefineMarkdown(artifact) + pageTail(artifact);
	const noteOf = (item: object): string | undefined => {
		const note = (item as { note?: ItemNote }).note;
		return note === undefined ? undefined : noteLine(note);
	};
	const removed = orphanedNotes(artifact);
	const removedSection = removed.length === 0 ? '' : [
		'', '## Notes on removed items', '',
		...removed.map(n => `- ${targetLabel(n.target)}: ${noteLine(n, [])}${replacedByText(n)}`),
		'',
	].join('\n');
	return renderDefineMarkdown({ ...artifact, body: notedBody(artifact) }, { noteOf }) + removedSection + pageTail(artifact);
}

/** The Define page with the repository's approved definition notes; every writer that re-renders a Define page uses
 *  this so the notes are kept. */
export function renderDefinePageWithNotes(repoPath: string, artifact: DefineArtifact): string {
	const epicHash = artifact.meta.epicHash;
	if (typeof epicHash !== 'string' || epicHash.length === 0) return renderDefinePage(artifact);
	return renderDefinePage(getEffectiveDefinition(repoPath, epicHash, artifact));
}

export function renderHldPage(artifact: HldArtifact): string {
	return renderHldMarkdown(artifact) + pageTail(artifact);
}

export function renderLldPage(artifact: LldArtifact): string {
	return renderLldMarkdown(artifact) + pageTail(artifact);
}

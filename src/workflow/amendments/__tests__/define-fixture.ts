/**
 * Test fixture (Story e1bfe4a4e63b6e95/s6): a disposable repository holding one Epic definition, approved or draft.
 * The Define has a global constraint k1, Story s1 (criteria ac1, ac2; local constraint k9) and Story s2 (criterion ac1).
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { contentHash } from '../../artifact-core/lifecycle.js';
import type { DefineArtifact } from '../../artifacts/define.js';
import { defineArtifactPaths } from '../../storage.js';
import { markApprovedSync } from '../../__tests__/lifecycle-fixtures.js';
import { mkAmendmentRepo } from './epic-head.js';

export const DEF_CREATED = '2026-07-01T00:00:00.000Z';

/** A repo holding a Define with a global constraint k1, Story s1 (criteria ac1, ac2; local constraint k9) and Story s2. */
export function seedDefineRepo(HASH: string, approved: boolean): string {
	const repo = mkAmendmentRepo(HASH);
	const paths = defineArtifactPaths(repo, HASH, DEF_CREATED, 'epic', 'test-epic');
	mkdirSync(dirname(paths.json), { recursive: true });
	const define: DefineArtifact = {
		meta: { workflow: 'define', runId: 'r1', repoPath: repo, createdAt: DEF_CREATED, epicCreatedAt: DEF_CREATED, model: 'client', elapsedMs: 0, repoIndexedAt: 'x', schemaVersion: 1, epicHash: HASH, epicSlug: 'test-epic' },
		body: {
			flavor: 'enhancement', problem: 'p', nonGoals: [], assumptions: [],
			constraints: [{ id: 'k1', text: 'Global rule', type: 'convention', source: 'c1' }],
			stories: [
				{ id: 's1', title: 'One', userValue: 'v', localConstraints: [{ id: 'k9', text: 'Local rule', type: 'invariant', source: 'c1' }],
				  acceptanceCriteria: [{ id: 'ac1', given: 'g', when: 'w', then: 't', operationalizes: ['k1'] }, { id: 'ac2', given: 'g2', when: 'w2', then: 't2', operationalizes: [] }] },
				{ id: 's2', title: 'Two', userValue: 'v', acceptanceCriteria: [{ id: 'ac1', given: 'g', when: 'w', then: 't', operationalizes: [] }] },
			],
			openQuestions: [],
		},
		citations: [{ id: 'c1', kind: 'analyze-bundle', ref: 'x' }],
	};
	writeFileSync(paths.json, JSON.stringify(define, null, 2) + '\n');
	if (approved) {
		markApprovedSync(paths.json);
		// an approved head records the hash of the content it approved, as the lifecycle writes it
		const head = JSON.parse(readFileSync(paths.json, 'utf8')) as { meta: { lifecycle: { revision: { contentHash: string } } }; body: unknown; citations: unknown };
		head.meta.lifecycle.revision.contentHash = contentHash('', { body: head.body, citations: head.citations });
		writeFileSync(paths.json, JSON.stringify(head, null, 2) + '\n');
	}
	return repo;
}


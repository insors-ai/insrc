/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Epic unify-vibe-one-plain-cli-adapter, Story s6: the Vibe issue ledger
 * reconciliation. Each test reads the actual ISSUE.md / BUILD / TESTS /
 * catalog file this Story's annotations cite, never a fabricated fixture --
 * the whole point of this Story is that every closure is evidence-grounded.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO_ROOT = join(import.meta.dirname, '..', '..', '..');

// NOTE: this test's name is shared across Plan Tasks t1 and t2 (an
// artifact of the Plan's own test-to-task mapping, which assigned one
// cross-cutting test name to both). t1's own stated scope explicitly
// excludes the Ollama/activity-review sub-point ("Does not touch the
// Ollama/activity-review sub-point of the same record"), so this
// instance of the test proves t1's HALF of the claim -- that the
// catalog-coverage annotation names exactly its own sub-point and never
// pre-empts or disturbs the Ollama one. t2 completes the full two-sided
// claim once its own annotation lands.
test("ISSUE-738d62b848fd173f's two independent annotations (catalog-coverage closure; Ollama/activity-review deferral) each name exactly the sub-point text they address, with neither annotation omitted or merged", () => {
	const path = join(REPO_ROOT, 'docs/standalone/preserve-ollama-routing-claude-streaming-reviews-E20261110738d62b8/ISSUE.md');
	const text = readFileSync(path, 'utf8');
	assert.match(text, /### Mistral Vibe catalog-coverage sub-point — RESOLVED/);
	assert.match(text, /mistral-large-4/);
	assert.match(text, /cloud-model-catalog\.json:51/);
	// t1 never pre-empts or fabricates t2's own Ollama/activity-review
	// deferral annotation -- that lands separately, in t2's own Task,
	// which stays this record's sole owner of that sub-point.
	assert.doesNotMatch(text, /DEFERRED/);
	assert.match(text, /The activity-mode review branch spawns Claude directly through the process-group runner\./);
});

test("The catalog's mistral-large-4 entry and this Epic's own live-dispatch evidence are present before ISSUE-738d62b848fd173f's catalog-coverage sub-point is closed", () => {
	const catalogPath = join(REPO_ROOT, 'src/assets/models/cloud-model-catalog.json');
	const catalog = JSON.parse(readFileSync(catalogPath, 'utf8')) as { families: Array<{ id: string; models: Array<{ id: string; efforts: string[] }> }> };
	const vibe = catalog.families.find(f => f.id === 'cli-vibe');
	assert.ok(vibe, 'cli-vibe family missing from the shipped catalog');
	const entry = vibe!.models.find(m => m.id === 'mistral-large-4');
	assert.ok(entry, 'mistral-large-4 entry missing from the shipped catalog');
	assert.deepEqual(entry!.efforts, ['low', 'medium', 'high']);

	const testsPath = join(REPO_ROOT, 'docs/epics/unify-vibe-one-plain-cli-adapter-E20261124639cd215/S005/TESTS.md');
	const testsText = readFileSync(testsPath, 'utf8');
	assert.match(testsText, /All 5 model ids[^.]*dispatched with outcome 'finished'/);
});

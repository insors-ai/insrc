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

test("ISSUE-738d62b848fd173f's catalog-coverage annotation names exactly its own sub-point text, independent of and without pre-empting the Ollama/activity-review sub-point (t1's own scope; the full two-sided check lands once t2 adds its own annotation)", () => {
	const path = join(REPO_ROOT, 'docs/standalone/preserve-ollama-routing-claude-streaming-reviews-E20261110738d62b8/ISSUE.md');
	const text = readFileSync(path, 'utf8');
	// The catalog-coverage annotation names exactly its own sub-point, with
	// its own heading.
	assert.match(text, /### Mistral Vibe catalog-coverage sub-point — RESOLVED/);
	assert.match(text, /mistral-large-4/);
	assert.match(text, /cloud-model-catalog\.json:51/);
	// t1 never pre-empts or fabricates t2's own Ollama/activity-review
	// deferral annotation -- that lands separately, in t2's own Task.
	assert.doesNotMatch(text, /DEFERRED/);
	// t1's own edit never disturbed the Reproduction/Root cause sections'
	// original Ollama-routing prose (the sub-point outside this Task's scope).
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

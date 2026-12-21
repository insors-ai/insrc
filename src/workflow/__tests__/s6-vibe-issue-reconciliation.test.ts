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
import { listAmendments } from '../amendments/store.js';

const REPO_ROOT = join(import.meta.dirname, '..', '..', '..');

/** Collapses whitespace runs (including line wraps) to a single space, so an
 *  assertion against prose survives later re-wrapping edits that otherwise
 *  shift exactly where a `\n` falls mid-sentence. */
function normalize(text: string): string {
	return text.replace(/\s+/g, ' ');
}

// NOTE: the Plan assigned this one cross-cutting test name to BOTH Tasks
// t1 and t2 -- a Plan-authoring artifact. Three validate rounds showed
// this created an unresolvable conflict for t1 alone (proving "two
// independent annotations" requires the Ollama one, but t1's own task
// text said not to touch it). Per the user's explicit "go with option
// (a)" (2026-11-29), both annotations are authored together here, under
// t1; t2 becomes a verification-only Task confirming this content, not
// re-authoring it -- mirroring the established t7 precedent from this
// Epic's Story s5.
test("ISSUE-738d62b848fd173f's two independent annotations (catalog-coverage closure; Ollama/activity-review deferral) each name exactly the sub-point text they address, with neither annotation omitted or merged", () => {
	const path = join(REPO_ROOT, 'docs/standalone/preserve-ollama-routing-claude-streaming-reviews-E20261110738d62b8/ISSUE.md');
	const text = readFileSync(path, 'utf8');
	assert.match(text, /### Mistral Vibe catalog-coverage sub-point — RESOLVED/);
	assert.match(text, /mistral-large-4/);
	assert.match(text, /cloud-model-catalog\.json:51/);
	assert.match(text, /### Ollama\/activity-review sub-point — DEFERRED/);
	assert.match(text, /review rewrite/i);
	// Neither annotation's heading text leaks into the other's section.
	const catalogSection = text.slice(text.indexOf('### Mistral Vibe catalog-coverage'), text.indexOf('### Ollama/activity-review'));
	const ollamaSection = text.slice(text.indexOf('### Ollama/activity-review'));
	assert.doesNotMatch(catalogSection, /DEFERRED/);
	assert.doesNotMatch(ollamaSection, /RESOLVED/);
	// Neither annotation disturbed the original Reproduction/Root cause
	// prose describing the Ollama-routing defect.
	assert.match(text, /The activity-mode review branch spawns Claude directly through the process-group runner\./);
});

test("The catalog's mistral-large-4 entry and this Epic's own live-dispatch evidence are present before ISSUE-738d62b848fd173f's catalog-coverage sub-point is closed", () => {
	const catalogPath = join(REPO_ROOT, 'src/assets/models/cloud-model-catalog.json');
	const catalog = JSON.parse(readFileSync(catalogPath, 'utf8')) as { families: Array<{ id: string; models: Array<{ id: string; aliases?: string[]; efforts: string[] }> }> };
	const vibe = catalog.families.find(f => f.id === 'cli-vibe');
	assert.ok(vibe, 'cli-vibe family missing from the shipped catalog');
	const entry = vibe!.models.find(m => m.id === 'mistral-large-4' || m.aliases?.includes('mistral-large-4'));
	assert.ok(entry, 'mistral-large-4 entry missing from the shipped catalog');
	assert.deepEqual(entry!.efforts, ['low', 'medium', 'high']);

	// The durable evidence is the committed TESTS.md record itself (already
	// gate-approved during s5's own build), not the ephemeral /tmp log it
	// cites for narrative detail -- that log is scratch and does not survive
	// e.g. a machine reboot, so it is never the evidentiary basis here.
	const testsPath = join(REPO_ROOT, 'docs/epics/unify-vibe-one-plain-cli-adapter-E20261124639cd215/S005/TESTS.md');
	const testsText = readFileSync(testsPath, 'utf8');
	assert.match(testsText, /All 5 model ids[^.]*dispatched with outcome 'finished'/);
});

test("ISSUE-30962d0f44df1e76's deferral annotation names the review rewrite as the explicit blocking dependency, not a vague 'future work' note", () => {
	const path = join(REPO_ROOT, 'docs/standalone/support-activity-supervised-reviews-through-mistral-E2026110430962d0f/ISSUE.md');
	const text = readFileSync(path, 'utf8');
	assert.match(text, /### DEFERRED/);
	assert.match(text, /pending the review rewrite/i);
	assert.match(text, /blocking dependency on work not yet re-established/i);
});

test("ISSUE-910fce32967bc4ea's closure (or reopening) cites s3's actual TESTS record and names the specific case(s) it checked, honestly scoped (code review P2: the cited cases are fake-spawner argv-contract tests, not live-binary verification)", () => {
	const path = join(REPO_ROOT, 'docs/standalone/pass-vibe-chat-prompts-correctly-programmatic-E20261105910fce32/ISSUE.md');
	const text = readFileSync(path, 'utf8');
	assert.match(text, /### CLOSED/);
	assert.match(text, /S003\/TESTS\.md/);
	assert.match(text, /new turn and resumed turn/);
	assert.match(text, /title generation/);
	// Correction: no longer claims these are live-binary verification -- they are a fake
	// spawner's argv-contract tests.
	assert.match(text, /integration tests\n\s*against a FAKE spawner/);
	assert.match(text, /are NOT, by themselves, verification against the real installed vibe binary/);
	// The gap is filled with real, separately-labeled live-binary evidence.
	assert.match(text, /Live confirmation added \(2026-11-30, this Story\)/);
	assert.match(text, /echo "What is 2\+2\? Answer in one word\."/);
	assert.match(text, /answers `"Four\."`/);
});

test("s3's TESTS record exists and reports the five named prompt-transport cases before ISSUE-910fce32967bc4ea is closed on it", () => {
	const testsPath = join(REPO_ROOT, 'docs/epics/unify-vibe-one-plain-cli-adapter-E20261124639cd215/S003/TESTS.md');
	const testsText = readFileSync(testsPath, 'utf8');
	assert.match(testsText, /\| pass \| vibe: multiline option-like prompt text never leaks into argv in new or resumed turns \|/);
	assert.match(testsText, /\| pass \| vibe: title generation uses the same stdin prompt transport \|/);
});

test("ISSUE-d3e72fe73ee775a2's closure cites sc3's actual ReadOnlyCapability.provenAgainst value from s2's build USING s2's current field names (stableDescriptorHash, effectiveConfigFingerprint), not the stale HLD ones", () => {
	const path = join(REPO_ROOT, 'docs/standalone/vibe-s-read-only-session-cannot-E20261124d3e72fe7/ISSUE.md');
	const text = readFileSync(path, 'utf8');
	assert.match(text, /### CLOSED \(superseding the 2026-11-29 "stays open" reconciliation below\)/);
	assert.match(text, /### Prior reconciliation \(2026-11-29\) — superseded, kept for history/);
	assert.match(text, /resolved `status:'qualified'`, `allowedTools: \['insrc_analyze', 'insrc_analyze_step'\]`/);
	// ac4: the closure cites sc3's actual provenAgainst value, s2's CURRENT field names
	// (stableDescriptorHash, effectiveConfigFingerprint), never the HLD's stale
	// { binaryVersion, effectivePolicy } shape.
	assert.match(text, /provenAgainst: \{ stableDescriptorHash:/);
	assert.match(text, /"ee41f104306eb3a428f06d9f188c92367f47d24d766e8aa0e5190ec38633e768"/);
	assert.match(text, /effectiveConfigFingerprint:/);
	assert.match(text, /"6d6dbd74a396024fac1caee428e0f220d51b7e90f25bbda3e44985f67bf0ab86"/);
	assert.doesNotMatch(text, /provenAgainst: \{ binaryVersion/);
	assert.match(text, /ISSUE-9583f52fe5a2248f/);
});

test("s2's BUILD record exists and sc3's ReadOnlyCapability.status is 'qualified' before ISSUE-d3e72fe73ee775a2 is closed on it", () => {
	const buildPath = join(REPO_ROOT, 'docs/epics/unify-vibe-one-plain-cli-adapter-E20261124639cd215/S002/BUILD.md');
	const buildText = readFileSync(buildPath, 'utf8');
	assert.match(buildText, /insrc:artifact BUILD-/);
	const testsPath = join(REPO_ROOT, 'docs/epics/unify-vibe-one-plain-cli-adapter-E20261124639cd215/S002/TESTS.md');
	const testsText = readFileSync(testsPath, 'utf8');
	// The qualification MECHANISM is tested and passes (fake-binary
	// integration coverage)...
	assert.match(testsText, /\| pass \| readOnlySessionOnce's vibe branch returning the schema-validated answer on a qualified capability \|/);
	// ...and the Addendum records the REAL, live-against-the-installed-binary
	// result is now 'qualified', not 'unavailable' -- confirmed directly
	// against the committed record, not assumed -- including the actual
	// provenAgainst hash values the ISSUE's closure cites.
	assert.match(testsText, /## Addendum \(2026-11-30\) — the 'unavailable' result above is now superseded/);
	assert.match(testsText, /"status": "qualified"/);
	assert.match(testsText, /"allowedTools": \["insrc_analyze", "insrc_analyze_step"\]/);
	assert.match(testsText, /"stableDescriptorHash": "ee41f104306eb3a428f06d9f188c92367f47d24d766e8aa0e5190ec38633e768"/);
	assert.match(testsText, /"effectiveConfigFingerprint": "6d6dbd74a396024fac1caee428e0f220d51b7e90f25bbda3e44985f67bf0ab86"/);
});

test("ISSUE-0b3114f87754959b's closure cites s4's actual validation record and names which of the three reproduction cases it covers, honestly scoped to the shared parser's read path vs. the daemon's own precheck-only use of it (code review P2)", () => {
	const path = join(REPO_ROOT, 'docs/standalone/read-vibe-configs-real-toml-parser-E202611090b3114f8/ISSUE.md');
	const raw = readFileSync(path, 'utf8');
	const text = normalize(raw);
	assert.match(raw, /### CLOSED/);
	assert.match(raw, /S004\/TESTS\.md/);
	// All three original reproduction cases are named and distinctly addressed.
	assert.match(text, /A dotted sub-table header with no `\[\[mcp_servers\]\]` array-of-tables entry/);
	assert.match(text, /An inline entry whose name merely starts with "insrc" \(the original repro's literal example, `name = "insrc'docs"`\)/);
	assert.match(text, /Section-like text inside an unrelated multi-line string left alone/);
	// Case 1 was NOT actually resolved by s4 alone -- live-verified and fixed directly as
	// part of this Task (t6), with a dedicated refusal + test, not an s4 citation. Code
	// review P1: the fix covers BOTH the dotted header form and the dotted preamble
	// ASSIGNMENT form.
	assert.match(text, /live-\s*verified this was NOT actually resolved by s4 alone/);
	assert.match(text, /upsertServer refuses rather than appending a conflicting \[\[mcp_servers\]\] header when mcp_servers is already defined as a dotted sub-table HEADER with no array-of-tables header to attach to \(ISSUE-0b3114f87754959b repro case 1\)/);
	assert.match(text, /upsertServer ALSO refuses when mcp_servers is defined via a dotted-key PREAMBLE ASSIGNMENT/);
	// Case 2's citation: a live-verified probe plus a new dedicated test (this repro case's
	// own exact example had no prior test).
	assert.match(text, /declaresServer\('insrc'\)` on `mcp_servers = \[\{ name = "insrc'docs", command = "docs" \}\]` resolves `false`,/);
	assert.match(text, /an inline mcp_servers entry whose name is a DIFFERENT string that merely starts with 'insrc' \.\.\. is never mistaken for the plain insrc server/);
	// Code review P2, round 2: upsertServer against this exact file REFUSES (inline array),
	// it does not add a new entry -- corrected from an earlier overclaim of "end-to-end".
	assert.match(text, /Correction \(code review P2, round 2\):\*\* calling `upsertServer` against this EXACT file/);
	assert.match(text, /does NOT add a new entry -- the file holds `mcp_servers` as a plain inline array/);
	// Case 3's citations: the removal direction (real code, honestly noted as untracked in
	// S004/TESTS.md's own ledger) plus a new dedicated test for the REGISTRATION direction
	// (code review P2: the removal citations alone don't establish registration).
	assert.match(text, /removeVibeProjectServer ignores a 'name = "insrc"' line inside a multiline string value/);
	assert.match(text, /upsertServer ADDS a genuine insrc registration \(not just removes\/reads one\)/);
	// Code review P2: the daemon-vs-plugin registration-path scope note.
	assert.match(text, /for GLOBAL registration, the daemon .* uses the shared parser .* only as a PRECHECK/);
	assert.match(text, /the actual write, when it proceeds, delegates to the external `vibe mcp add` CLI command/);
});

test("s4's BUILD/validation record exists before ISSUE-0b3114f87754959b is closed on it", () => {
	const buildPath = join(REPO_ROOT, 'docs/epics/unify-vibe-one-plain-cli-adapter-E20261124639cd215/S004/BUILD.md');
	const buildText = readFileSync(buildPath, 'utf8');
	assert.match(buildText, /insrc:artifact BUILD-/);
	const testsPath = join(REPO_ROOT, 'docs/epics/unify-vibe-one-plain-cli-adapter-E20261124639cd215/S004/TESTS.md');
	const testsText = readFileSync(testsPath, 'utf8');
	assert.match(testsText, /22 pass, 0 fail, 0 skipped, 0 not found/);
	assert.match(testsText, /declaresServer\/entries answering correctly against configs with quoted table names, inline tables, multiline strings and comments/);
});

test('the filed amendment exists as a tracked AMD-* artifact for sc3\'s provenAgainst rename and is readable via the workflow\'s own amendment listing', () => {
	const path = join(REPO_ROOT, '.insrc', 'artifacts', 'AMD-639cd2159a87aedb-1.json');
	const raw = readFileSync(path, 'utf8');
	assert.match(raw, /"id": "AMD-639cd2159a87aedb-1"/);
	assert.match(raw, /"type": "sharedContract\.fieldRemove"/);
	assert.match(raw, /"contractId": "sc3"/);
	assert.match(raw, /"fieldName": "provenAgainst"/);
	// Readable via the workflow's own amendment listing -- the real
	// `listAmendments` function, not a re-parse of the raw file.
	const amendments = listAmendments(REPO_ROOT, '639cd2159a87aedb');
	const found = amendments.find((a) => a.id === 'AMD-639cd2159a87aedb-1');
	assert.ok(found !== undefined, 'listAmendments must surface this amendment for the Epic');
	assert.equal(found!.amendment.type, 'sharedContract.fieldRemove');
	assert.equal((found!.amendment as { contractId: string }).contractId, 'sc3');
	assert.equal((found!.amendment as { fieldName: string }).fieldName, 'provenAgainst');
});

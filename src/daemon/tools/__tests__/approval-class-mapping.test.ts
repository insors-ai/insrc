/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * One-tool-registry epic, s3/t7: every builtin is mapped onto the approval field.
 * The snapshot fixtures/approval-snapshot.json was taken from the live registry BEFORE the rewrite:
 * for each of the 228 tools, its id, input schema, the old requiresApproval (true, false, absent or a
 * function, with the function's answer for ten probe inputs) and the old destructive flag.
 * Run: npx tsx --test src/daemon/tools/__tests__/approval-class-mapping.test.ts
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { registerBuiltinTools } from '../builtins/index.js';
import { resolveApprovalClass } from '../approval-policy.js';
import { listTools } from '../registry.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, '..', '..', '..');

interface SnapshotTool {
	id: string;
	inputSchema: unknown;
	requiresApproval: 'true' | 'false' | 'absent' | 'function';
	destructive: boolean;
	probes?: Array<{ input: Record<string, unknown>; asks: boolean }> | undefined;
}
const snapshotFile = JSON.parse(readFileSync(join(HERE, 'fixtures', 'approval-snapshot.json'), 'utf8')) as { tools: SnapshotTool[]; addedByS4?: { id: string; inputSchema: unknown; approval: string }[] };
const snapshot = snapshotFile.tools;

/** Former requiresApproval-true tools that Story s4 turned into per-input classes. */
const PER_INPUT_SINCE_S4 = new Set(['git_reset', 'git_push', 'git_checkout']);

/** Former requiresApproval-true tools that Story s5 made destructive or per-input: never none. */
const PER_INPUT_OR_DESTRUCTIVE_SINCE_S5 = new Set([
	'gh_issue_close', 'gh_pr_close', 'gh_pr_merge', 'gh_release_delete', 'gh_repo_delete', 'gh:project:item-delete', 'gh_release_edit', 'gh_repo_clone',
]);

registerBuiltinTools();
const live = new Map(listTools().map(t => [t.id, t]));

test('approval-class-mapping.test.ts: every former requiresApproval true builtin is common, every predicate one is per-input, and every former false or absent tool resolves to none', () => {
	assert.equal(snapshot.length, 228, 'the snapshot covers every builtin');
	const counts = { common: 0, perInput: 0, none: 0 };
	for (const old of snapshot) {
		const tool = live.get(old.id);
		assert.ok(tool, `${old.id} is still registered`);
		if (old.destructive) continue; // covered by the next test
		if (old.requiresApproval === 'true') {
			if (PER_INPUT_SINCE_S4.has(old.id)) {
				// s4 made these per-input (destructive for hard reset, forced push, checkout of a path): still never none
				assert.equal(typeof tool.approval, 'function', old.id);
				assert.ok(['common', 'destructive'].includes(resolveApprovalClass(tool, {})), old.id);
			} else if (PER_INPUT_OR_DESTRUCTIVE_SINCE_S5.has(old.id)) {
				// s5 raised these to destructive (or to a per-input class): still never none
				assert.ok(['common', 'destructive'].includes(resolveApprovalClass(tool, {})), old.id);
			} else {
				assert.equal(tool.approval, 'common', old.id);
			}
			counts.common += 1;
		} else if (old.requiresApproval === 'function') {
			assert.equal(typeof tool.approval, 'function', old.id);
			for (const p of old.probes!) {
				// s8 made 'show' a real read of git_remote (it was any op but list, so it asked)
				if (old.id === 'git_remote' && (p.input as { op?: string }).op === 'show') { continue; }
				// a call that asked stays asking (s4 marks some of them destructive); a read stays none
				const cls = resolveApprovalClass(tool, p.input);
				assert.ok(p.asks ? cls === 'common' || cls === 'destructive' : cls === 'none', `${old.id} ${JSON.stringify(p.input)} is ${cls}`);
			}
			counts.perInput += 1;
		} else {
			assert.equal(tool.approval, undefined, `${old.id} declares no approval`);
			assert.equal(resolveApprovalClass(tool, {}), 'none', `${old.id} does not ask`);
			counts.none += 1;
		}
	}
	assert.deepEqual(counts, { common: 104, perInput: 7, none: 109 });
});

test('approval-class-mapping.test.ts: the eight destructive builtins are destructive', () => {
	const destructive = snapshot.filter(t => t.destructive).map(t => t.id).sort();
	assert.deepEqual(destructive, [
		'cloud_aws_cloudformation_delete', 'cloud_aws_ec2_terminate', 'cloud_aws_s3_rm', 'cloud_az_vm_delete',
		'cloud_gcp_compute_delete', 'cloud_gcp_run_delete', 'cloud_gcp_storage_rm', 'k8s_delete',
	]);
	for (const id of destructive) assert.equal(live.get(id)!.approval, 'destructive', id);
	// Later Stories (the git, gh and Jira families) may mark more operations destructive; the eight must stay so.
	const now = new Set([...live.values()].filter(t => t.approval === 'destructive').map(t => t.id));
	for (const id of destructive) assert.ok(now.has(id), id);
});

function sourceFiles(dir: string, out: string[] = []): string[] {
	for (const name of readdirSync(dir)) {
		if (name === 'node_modules' || name === '__tests__') continue;
		const p = join(dir, name);
		if (statSync(p).isDirectory()) sourceFiles(p, out);
		else if (/\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name)) out.push(p);
	}
	return out;
}

test('approval-class-mapping.test.ts: no builtin still declares requiresApproval or destructive', () => {
	for (const tool of live.values()) {
		assert.equal('requiresApproval' in tool, false, `${tool.id} declares requiresApproval`);
		assert.equal('destructive' in tool, false, `${tool.id} declares destructive`);
	}
	const offenders: string[] = [];
	for (const file of sourceFiles(SRC)) {
		const text = readFileSync(file, 'utf8');
		if (/\brequiresApproval\b/.test(text) || /^\s*(readonly\s+)?destructive\??\s*[:(]/m.test(text)) offenders.push(file.slice(SRC.length + 1));
	}
	assert.deepEqual(offenders, [], 'no source file declares the old fields');
});

test('approval-class-mapping.test.ts: the tool ids and input schemas match the snapshot taken before the rewrite', () => {
	// Every tool of the snapshot is still registered with the same input schema. Tools that later Stories
	// add are not in the snapshot and are not compared.
	// The two project item tools passed --project-id, a flag gh 2.46.0 lacks: they take the project number now (gh-compat.test.ts pins the corrected schemas).
	const corrected = new Set(['gh:project:item-archive', 'gh:project:item-delete']);
	// Optional inputs added since the snapshot (the snapshot stays pinned): every other property is the snapshot's.
	const S8_EXTENDED = new Set(['git_stash', 'git_worktree', 'git_remote', 'git_branch', 'git_tag']);
	const ADDED_SINCE = new Map([['git_ls_files', ['maxBytes']], ['git_push', ['configured']], ['gh_pr_view', ['jsonFields']],
		['git_status', ['paths', 'untrackedFiles']], ['git_log', ['firstParent']], ['git_diff', ['againstWorktree', 'excludeDeleted']], ['git_worktree', ['startPoint']], ['git_stage', ['force']], ['git_show', ['excludeDeleted']], ['pkg_audit', ['reviewedRepo']]]);
	for (const old of snapshot) {
		assert.ok(live.has(old.id), `${old.id} is still registered`);
		if (corrected.has(old.id)) { continue; }
		const schema = JSON.parse(JSON.stringify(live.get(old.id)!.inputSchema)) as { properties: Record<string, unknown> };
		for (const added of ADDED_SINCE.get(old.id) ?? []) { delete schema.properties[added]; }
		if (S8_EXTENDED.has(old.id)) {
			// s8 added inputs and values of `op` to these five (git-approval.test.ts lists each); everything else is the snapshot's
			const before = old.inputSchema as { properties: Record<string, { enum?: string[] }> };
			for (const name of Object.keys(schema.properties)) { if (!(name in before.properties) && !(ADDED_SINCE.get(old.id) ?? []).includes(name)) { delete schema.properties[name]; } }
			const op = schema.properties['op'] as { enum: string[] };
			op.enum = op.enum.filter(v => before.properties['op']!.enum!.includes(v));
		}
		assert.deepEqual(schema, old.inputSchema, `${old.id} input schema`);
	}
});

test('approval-class-mapping.test.ts: the twelve git tools of Story s4 are registered, ten of them reads and two per-input', () => {
	const reads = ['git_rev_parse', 'git_rev_list', 'git_ls_files', 'git_ls_tree', 'git_cat_file', 'git_for_each_ref', 'git_show_ref', 'git_merge_base', 'git_hash_object', 'git_path_history'];
	for (const id of reads) {
		const tool = live.get(id);
		assert.ok(tool, `${id} is registered`);
		assert.equal(tool.approval, undefined, `${id} declares no approval`);
		assert.equal(resolveApprovalClass(tool, {}), 'none', id);
		assert.ok(tool.outputSchema !== undefined, `${id} declares a typed result`);
		assert.equal(snapshot.some(s => s.id === id), false, `${id} is new: it is not in the snapshot of the 228`);
	}
	// the ids and input schemas of the twelve are recorded beside the snapshot of the 228
	const added = snapshotFile.addedByS4 ?? [];
	assert.equal(added.length, 12);
	for (const rec of added) {
		const tool = live.get(rec.id);
		assert.ok(tool, `${rec.id} is registered`);
		const schema = JSON.parse(JSON.stringify(tool.inputSchema)) as { properties: Record<string, unknown> };
		// Story s7 adds one optional input to git_cat_file (a lowerable time limit); the snapshot is not edited, so it is set aside here
		if (rec.id === 'git_cat_file') {
			assert.ok(schema.properties['timeoutMs'] !== undefined, 'git_cat_file has the s7 timeoutMs input');
			delete schema.properties['timeoutMs'];
		}
		// the add-optional-output-budget-git-ls Story adds one optional input to git_ls_files (maxBytes), set aside the same way
		if (rec.id === 'git_ls_files') {
			assert.ok(schema.properties['maxBytes'] !== undefined, 'git_ls_files has the maxBytes input');
			delete schema.properties['maxBytes'];
		}
		// Story s9 (tasks t24 and t2) adds one optional input each to git_rev_list (parents), git_ls_tree (fullTree), git_hash_object (type) and git_rev_parse (gitPath), set aside the same way
		for (const [id, input] of [['git_rev_list', 'parents'], ['git_ls_tree', 'fullTree'], ['git_hash_object', 'type'], ['git_rev_parse', 'gitPath']] as const) {
			if (rec.id === id) {
				assert.ok(schema.properties[input] !== undefined, `${id} has the s9 ${input} input`);
				delete schema.properties[input];
			}
		}
		assert.deepEqual(schema, rec.inputSchema, `${rec.id} input schema`);
		assert.equal(typeof tool.approval === 'function' ? 'per-input' : tool.approval ?? 'none', rec.approval, `${rec.id} approval`);
	}
	assert.deepEqual(added.map(a => a.id).sort(), [...reads, 'git_symbolic_ref', 'git_fetch_refs'].sort());
	const symbolic = live.get('git_symbolic_ref')!;
	assert.deepEqual(['get', 'set', 'delete'].map(op => resolveApprovalClass(symbolic, { op })), ['none', 'common', 'destructive']);
	const fetchRefs = live.get('git_fetch_refs')!;
	assert.equal(resolveApprovalClass(fetchRefs, { refspecs: ['+refs/heads/a:refs/remotes/o/a'] }), 'none');
	assert.equal(resolveApprovalClass(fetchRefs, { refspecs: ['+refs/heads/a:refs/heads/a'] }), 'destructive');
});

/** The snapshot as Story s4 left it; Story s5 does not edit it. */
const SNAPSHOT_SHA256 = '558bdaa725e3309cd5bbf9552395e53f2ad66da280d0fb768658b6c50e3fdc6c';

test('approval-class-mapping.test.ts: PER_INPUT_OR_DESTRUCTIVE_SINCE_S5 members resolve to common or destructive and never none, and the snapshot is not edited', () => {
	assert.deepEqual([...PER_INPUT_OR_DESTRUCTIVE_SINCE_S5].sort(), [
		'gh:project:item-delete', 'gh_issue_close', 'gh_pr_close', 'gh_pr_merge', 'gh_release_delete', 'gh_release_edit', 'gh_repo_clone', 'gh_repo_delete',
	]);
	const expected: Record<string, [common: Record<string, unknown>, destructive: Record<string, unknown> | undefined]> = {
		gh_issue_close: [{}, undefined], gh_pr_close: [{}, undefined], gh_pr_merge: [{}, undefined],
		gh_release_delete: [{}, undefined], gh_repo_delete: [{}, undefined], 'gh:project:item-delete': [{}, undefined],
		gh_release_edit: [{ tag: 'v1', title: 't' }, { tag: 'v1', newTag: 'v2' }],
		gh_repo_clone: [{ repo: 'o/r' }, { repo: 'o/r', extraArgs: ['--upload-pack=x'] }],
	};
	for (const id of PER_INPUT_OR_DESTRUCTIVE_SINCE_S5) {
		const tool = live.get(id);
		assert.ok(tool, `${id} is registered`);
		const was = snapshot.find(t => t.id === id);
		assert.equal(was?.requiresApproval, 'true', `${id} asked before`);
		const [plain, raised] = expected[id]!;
		const cls = resolveApprovalClass(tool, plain);
		assert.notEqual(cls, 'none', id);
		if (raised === undefined) { assert.equal(cls, 'destructive', id); }
		else { assert.equal(cls, 'common', id); assert.equal(resolveApprovalClass(tool, raised), 'destructive', id); }
	}
	// the snapshot file is byte-identical to the one s4 left, and still holds the 228 rows
	const bytes = readFileSync(join(HERE, 'fixtures', 'approval-snapshot.json'));
	assert.equal(createHash('sha256').update(bytes).digest('hex'), SNAPSHOT_SHA256);
	assert.equal(snapshot.length, 228);
});

test('approval-class-mapping.test.ts: the 228-row snapshot is not edited and addedByS5 lists the new tools', () => {
	const file = JSON.parse(readFileSync(join(HERE, 'fixtures', 'added-by-s5.json'), 'utf8')) as { tools: { id: string; inputSchema: unknown; approval: string }[] };
	assert.equal(snapshot.length, 228);
	assert.equal('addedByS5' in snapshotFile, false, 'the new tools are recorded beside the snapshot, not in it');
	const ids = new Set(snapshot.map(t => t.id));
	for (const rec of file.tools) {
		const tool = live.get(rec.id);
		assert.ok(tool, `${rec.id} is registered`);
		assert.equal(ids.has(rec.id), false, `${rec.id} is new: it is not in the snapshot of the 228`);
		const schema = JSON.parse(JSON.stringify(tool.inputSchema)) as { properties: Record<string, unknown> };
		// Story s7 adds one optional input to git_cat_file (a lowerable time limit); the snapshot is not edited, so it is set aside here
		if (rec.id === 'git_cat_file') {
			assert.ok(schema.properties['timeoutMs'] !== undefined, 'git_cat_file has the s7 timeoutMs input');
			delete schema.properties['timeoutMs'];
		}
		assert.deepEqual(schema, rec.inputSchema, `${rec.id} input schema`);
		assert.equal(typeof tool.approval === 'function' ? 'per-input' : tool.approval ?? 'none', rec.approval, `${rec.id} approval`);
	}
});

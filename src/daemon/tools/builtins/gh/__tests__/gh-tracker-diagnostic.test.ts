/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * One-tool-registry epic, s7/t9: the typed-issue op keeps the API's rejection text in failure.original, capped by the
 * seam itself; every other gh failure is unchanged.
 * Run: npx tsx --test src/daemon/tools/builtins/gh/__tests__/gh-tracker-diagnostic.test.ts
 */

import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';

import { cleanup } from '../../../__tests__/_proc.js';
import { installStandInBin } from '../../../__tests__/_bin.js';
import type { StandInBin } from '../../../__tests__/_bin.js';
import { ORIGINAL_MAX_CHARS, executeTool } from '../../../executor.js';
import { _resetRegistryForTests } from '../../../registry.js';
import type { ToolDeps } from '../../../types.js';
import { FAILURE_ORIGINAL_MAX_CHARS } from '../helpers.js';
import { registerGhTools } from '../index.js';

let bin: StandInBin | undefined;
afterEach(() => { bin?.restore(); if (bin) cleanup(bin.dir); bin = undefined; _resetRegistryForTests(); });
const deps: ToolDeps = { sessionId: 't', repoPath: '/tmp', send: () => {}, requestId: 0, approvalMode: 'auto' };
const CREATE = { op: 'issue_create_typed', owner: 'o', repo: 'r', title: 'T', body: 'B', type: 'Epic' };
const R422 = 'gh: Validation Failed: the issue type is not enabled for this organization (HTTP 422)';

test('gh-tracker-diagnostic.test.ts: issue_create_typed on an HTTP 422 that names issue types returns a rejected failure whose failure.original is the exact trimmed API text', async () => {
	registerGhTools();
	bin = installStandInBin('gh', `echo '  ${R422}  ' 1>&2; exit 1`);
	const r = await executeTool('gh_tracker', CREATE, deps);
	assert.equal(r.success, false);
	assert.equal(r.failure?.kind, 'rejected');
	assert.equal(r.failure?.original, R422, 'exactly what the s10 typed-issue fallback reads');
	assert.match(r.failure?.message ?? '', /HTTP 422/);
});

test('gh-tracker-diagnostic.test.ts: when the 422 body is JSON on stdout and only a generic line is on stderr, failure.original keeps both streams so the structured errors array survives', async () => {
	registerGhTools();
	const body = '{"message":"Validation Failed","errors":[{"resource":"Issue","code":"invalid","field":"type"}]}';
	bin = installStandInBin('gh', `echo 'gh: Validation Failed (HTTP 422)' 1>&2; echo '${body}'; exit 1`);
	const r = await executeTool('gh_tracker', CREATE, deps);
	assert.equal(r.success, false);
	assert.equal(r.failure?.kind, 'rejected');
	assert.match(r.failure?.message ?? '', /HTTP 422/);
	assert.ok(r.failure?.original?.includes('"field":"type"'), 'the stdout JSON body is in failure.original');
	assert.ok(r.failure?.original?.includes('gh: Validation Failed'), 'the stderr line is kept too');
});

test('gh-tracker-diagnostic.test.ts: verbose stderr cannot crowd out a JSON body on stdout — the body leads failure.original and the status is carried', async () => {
	registerGhTools();
	const body = '{"message":"Validation Failed","errors":[{"resource":"Issue","code":"invalid","field":"type"}]}';
	bin = installStandInBin('gh', `echo 'gh: Validation Failed (HTTP 422)' 1>&2; printf '%05000d' 0 1>&2; echo '${body}'; exit 1`);
	const r = await executeTool('gh_tracker', CREATE, deps);
	assert.equal(r.success, false);
	assert.equal(r.failure?.kind, 'rejected');
	assert.equal(r.failure?.status, 422, 'the status comes from gh error line');
	assert.ok(r.failure?.original?.startsWith(body), 'the JSON body leads, so the 4000-char cap keeps it');
	assert.ok(r.failure?.original?.includes('"field":"type"'));
});

test('gh-tracker-diagnostic.test.ts: the status comes from gh\'s OWN last error line, not the first HTTP token in stderr; errorFields are parsed from the raw body', async () => {
	registerGhTools();
	const body = '{"message":"Validation Failed","errors":[{"resource":"Issue","code":"invalid","field":"type"}]}';
	// an earlier warning line mentioning HTTP 422 must not win over the gh: line's HTTP 500
	bin = installStandInBin('gh', `echo 'warning: upstream answered HTTP 422 earlier' 1>&2; echo 'gh: Internal Server Error (HTTP 500)' 1>&2; exit 1`);
	let r = await executeTool('gh_tracker', CREATE, deps);
	assert.equal(r.failure?.status, 500, 'the gh: line wins over an earlier HTTP 422 warning');
	// and the reverse: an earlier HTTP 500 warning must not mask a genuine gh: 422
	bin.restore(); cleanup(bin.dir);
	bin = installStandInBin('gh', `echo 'warning: upstream answered HTTP 500 earlier' 1>&2; echo '${body}' 1>&2; echo 'gh: Validation Failed (HTTP 422)' 1>&2; exit 1`);
	r = await executeTool('gh_tracker', CREATE, deps);
	assert.equal(r.failure?.status, 422);
	assert.deepEqual(r.failure?.errorFields, ['type'], 'the errors array fields are carried from the raw body');
	// within one gh: line the status is the LAST HTTP token: a message quoting an earlier HTTP 422 cannot spoof a 500
	bin.restore(); cleanup(bin.dir);
	bin = installStandInBin('gh', `echo 'gh: issue type service returned HTTP 422 (HTTP 500)' 1>&2; exit 1`);
	r = await executeTool('gh_tracker', CREATE, deps);
	assert.equal(r.failure?.status, 500);
	// a statusless gh: error plus an unrelated warning mentioning HTTP 422 yields NO status (never scanned from text)
	bin.restore(); cleanup(bin.dir);
	bin = installStandInBin('gh', `echo 'warning: an earlier request got HTTP 422' 1>&2; echo 'gh: something went wrong' 1>&2; exit 1`);
	r = await executeTool('gh_tracker', CREATE, deps);
	assert.equal(r.failure?.status, undefined);
	// with -i the response status line on stdout is the authoritative status
	bin.restore(); cleanup(bin.dir);
	bin = installStandInBin('gh', `printf 'HTTP/2.0 422 Unprocessable Entity\\r\\nContent-Type: application/json\\r\\n\\r\\n{"errors":[{"field":"type"}]}' ; echo 'gh: Validation Failed' 1>&2; exit 1`);
	r = await executeTool('gh_tracker', CREATE, deps);
	assert.equal(r.failure?.status, 422);
	assert.deepEqual(r.failure?.errorFields, ['type']);
});

test('gh-tracker-diagnostic.test.ts: a diagnostic text of 5000 characters is cut to 4000 in failure.original by the seam and failure.message is unchanged', async () => {
	registerGhTools();
	bin = installStandInBin('gh', "printf '%05000d' 0 1>&2; exit 1");
	const r = await executeTool('gh_tracker', CREATE, deps);
	assert.equal(r.failure?.original?.length, 4000);
	assert.ok((r.failure?.message.length ?? 0) >= 5000, 'the message keeps all 5000 characters');
	assert.equal(FAILURE_ORIGINAL_MAX_CHARS, ORIGINAL_MAX_CHARS);
	assert.equal(FAILURE_ORIGINAL_MAX_CHARS, 4000);
});

test('gh-tracker-diagnostic.test.ts: the same 422 from an existing gh tool still has no failure.original, and a spawn error from the same op and from an existing tool still has failure.original equal to the trimmed stderr', async () => {
	registerGhTools();
	bin = installStandInBin('gh', `echo '${R422}' 1>&2; exit 1`);
	const existing = await executeTool('gh_issue_create', { title: 'T' }, deps);
	assert.equal(existing.success, false);
	assert.equal(existing.failure?.original, undefined, 'an existing tool does not opt in');
	const sameOp = await executeTool('gh_tracker', { op: 'comments_list', owner: 'o', repo: 'r', number: 5 }, deps);
	assert.equal(sameOp.failure?.original, undefined, 'a tracker op that does not opt in keeps today\'s failure');
	bin.restore(); cleanup(bin.dir); bin = undefined;
	const saved = process.env['PATH']; process.env['PATH'] = '/nonexistent';
	try {
		const a = await executeTool('gh_tracker', CREATE, deps);
		const b = await executeTool('gh_issue_create', { title: 'T' }, deps);
		for (const r of [a, b]) {
			assert.equal(r.failure?.kind, 'missing-tool');
			assert.equal(r.failure?.original, (r.failure?.original ?? '').trim());
			assert.ok((r.failure?.original ?? '').length > 0, 'the spawn error keeps its stderr as original');
		}
	} finally { process.env['PATH'] = saved; }
});

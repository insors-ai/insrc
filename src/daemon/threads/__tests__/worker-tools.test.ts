/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Bugfix 276a059d, task t1: every thread that runs tools has the tools, the tracker refresh rules and the data
 * drivers of its own. Real session and shared-state workers behind the real router and session pool.
 */

import { startToolDaemon, git, REPO } from './helpers/tool-daemon.js';

import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const { registerDaemonTools } = await import('../../tools/register-daemon-tools.js');
const { listTools } = await import('../../tools/registry.js');
const { _toolHookIdsForTests } = await import('../../tools/hooks.js');
const { listRegisteredKinds } = await import('../../db/registry.js');
import type { SessionId } from '../channel.js';
import type { ToolResult } from '../../tools/types.js';

const A: SessionId = { label: 'mcp', pid: process.pid };

let daemon: Awaited<ReturnType<typeof startToolDaemon>>;
before(async () => { daemon = await startToolDaemon(); });
after(async () => { await daemon?.close(); });

interface Registry { readonly threadId: number; readonly tools: string[]; readonly hooks: string[]; readonly drivers: string[]; readonly ran?: ToolResult }

test('tools.call of git_status and file_read succeeds on a session worker and on the unattributed worker', { timeout: 60_000 }, async () => {
	for (const session of [A, undefined]) {
		const status = await daemon.callTool('git_status', { cwd: REPO }, session).result();
		assert.equal(status.success, true, status.output);
		const read = await daemon.callTool('file_read', { path: join(REPO, 'people.csv') }, session).result();
		assert.equal(read.success, true, read.output);
		assert.match(read.output, /ann,41/);
	}
	const on = daemon.pool.sessions();
	assert.deepEqual(on.map(w => w.session?.label ?? 'unattributed').sort(), ['mcp', 'unattributed'], 'two different workers served them');
});

test('A session worker and the shared-state worker report the same tool ids, rules and driver kinds as the main-thread registration', { timeout: 60_000 }, async () => {
	registerDaemonTools(daemon.db);
	const here = { tools: listTools().map(t => t.id).sort(), hooks: _toolHookIdsForTests(), drivers: listRegisteredKinds().map(k => k.kind).sort() };
	assert.ok(here.tools.includes('git_status') && here.drivers.includes('csv'));
	assert.deepEqual(here.hooks, ['tracker-refresh-after-pull', 'tracker-refresh-after-push']);

	const session = await daemon.rpc<Registry>('test.toolRegistry', null, A);
	const shared = await daemon.router.request('session', 'test.toolRegistry', { run: { toolId: 'git_status', input: { cwd: REPO }, repoPath: REPO } }, { shared: true }) as Registry;
	assert.notEqual(session.threadId, shared.threadId);
	for (const worker of [session, shared]) {
		assert.deepEqual({ tools: worker.tools, hooks: worker.hooks, drivers: worker.drivers }, here);
	}
	assert.equal(shared.ran?.success, true, 'a read tool runs on the shared-state worker');
});

test('A file-based database tool answers on a session worker', { timeout: 60_000 }, async () => {
	const described = await daemon.callTool('db_file_describe', { connectionId: 'people' }, A).result();
	assert.equal(described.success, true, described.output);
	assert.match(described.output, /\| name \|/);
	assert.match(described.output, /\| age \|/);
});

test('A successful git_push from a worker runs the tracker refresh rule', { timeout: 60_000 }, async () => {
	// A work item whose head cannot be read: the refresh reports it, which is how the test sees that the rule ran.
	const artifacts = join(REPO, '.insrc', 'artifacts');
	mkdirSync(artifacts, { recursive: true });
	writeFileSync(join(artifacts, 'DEF-0000000000000000.json'), 'not json');
	git('commit', '--quiet', '--allow-empty', '-m', 'second');

	const pushed = await daemon.callTool('git_push', { cwd: REPO }, A).result();
	assert.equal(pushed.success, true, pushed.output);
	assert.deepEqual(pushed.hookFailures?.map(f => f.hookId), ['tracker-refresh-after-push']);
	assert.match(pushed.hookFailures![0]!.message, /0000000000000000/);
});

test('The start-up function is imported only by the main thread entry and the session worker entry', () => {
	const src = fileURLToPath(new URL('../../../', import.meta.url));
	const importers = (readdirSync(src, { recursive: true }) as string[])
		.map(f => f.replaceAll('\\', '/'))
		.filter(f => f.endsWith('.ts') && !f.includes('__tests__'))
		.filter(f => /(?:from\s+|import\(\s*)'[^']*register-daemon-tools\.js'/.test(readFileSync(join(src, f), 'utf8')))
		.map(f => relative(src, join(src, f)).replaceAll('\\', '/'))
		.sort();
	assert.deepEqual(importers, ['daemon/index.ts', 'daemon/threads/session-worker.ts']);
});

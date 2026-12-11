/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Bugfix 276a059d, task t3: one approval exchange for the whole daemon. Two client identities on real session
 * workers behind the real router, so a broker of a worker's own cannot pass; approval.subscribe and
 * approval.answer are served on this thread, as the daemon serves them on its main thread.
 */

import { startToolDaemon, git, REPO } from './helpers/tool-daemon.js';

import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';

const { approvalAnswer, approvalBroker, approvalSubscribe } = await import('../../approval.js');
const { MAIN_THREAD_STATE_METHODS } = await import('../method-class.js');
import type { ApprovalAnswerResult, ApprovalGateFrame, IpcStreamMessage } from '../../../shared/types.js';
import type { SessionId } from '../channel.js';

const A: SessionId = { label: 'cli', pid: process.pid };
const B: SessionId = { label: 'mcp', pid: process.pid };

let daemon: Awaited<ReturnType<typeof startToolDaemon>>;
before(async () => {
	daemon = await startToolDaemon({ rpc: { 'approval.answer': approvalAnswer }, stream: { 'approval.subscribe': approvalSubscribe } });
});
after(async () => { await daemon?.close(); });

async function until(condition: () => boolean | Promise<boolean>, what: string): Promise<void> {
	const end = Date.now() + 20_000;
	while (!await condition()) {
		if (Date.now() > end) assert.fail(`timed out waiting until ${what}`);
		await new Promise(r => setTimeout(r, 10));
	}
}

/** Whether any client is subscribed: an abandoned request is 'no-client' with none, 'cancelled' with one. */
const attached = async (): Promise<boolean> =>
	await approvalBroker.ask({ requestId: 'probe' } as never, AbortSignal.abort()) === 'cancelled';

/** An open approval stream of `session`, with the gate frames it has been sent. */
async function subscribe(session: SessionId) {
	const stream = daemon.send('approval.subscribe', {}, session, true);
	const frames = (): ApprovalGateFrame[] => stream.replies.flatMap(e => e.kind === 'frame' ? [(e.frame as IpcStreamMessage).data as ApprovalGateFrame] : []);
	const requests = () => frames().flatMap(f => f.type === 'request' ? [f.request] : []);
	const cancels = () => frames().flatMap(f => f.type === 'cancel' ? [`${f.requestId}:${f.reason}`] : []);
	await until(attached, 'a client is subscribed');
	return {
		requests, cancels,
		/** The request that arrives next after the first `seen`. */
		async next(seen: number) {
			await until(() => requests().length > seen, `request ${seen + 1} arrives`);
			return requests()[seen]!;
		},
		answer: (requestId: string, decision: 'approve' | 'decline') => daemon.rpc<ApprovalAnswerResult>('approval.answer', { requestId, decision }, session),
		async close(): Promise<void> { stream.cancel(); },
	};
}

const tags = (): string[] => git('tag').split('\n').filter(t => t !== '');
const deleteTag = (name: string) => daemon.callTool('git_tag', { cwd: REPO, op: 'delete', name }, B);

/** Close the streams and wait until the broker has none, so the next test starts with no client. */
async function detach(...subscriptions: { close(): Promise<void> }[]): Promise<void> {
	for (const s of subscriptions) await s.close();
	await until(async () => !await attached(), 'no client is subscribed');
}

test('Subscribing starts no session worker', { timeout: 60_000 }, async () => {
	const a = await subscribe(A);
	assert.deepEqual(await a.answer('nobody-asked', 'approve'), { accepted: false });
	assert.deepEqual(daemon.pool.sessions(), []);
	assert.deepEqual(daemon.pool.liveThreadIds(), []);
	await detach(a);
});

test('approval.subscribe and approval.answer are main-thread methods', () => {
	assert.ok(MAIN_THREAD_STATE_METHODS.has('approval.subscribe'));
	assert.ok(MAIN_THREAD_STATE_METHODS.has('approval.answer'));
});

test('Client A subscribes, client B deletes a tag: A is asked, approve deletes it, decline leaves it', { timeout: 60_000 }, async () => {
	git('tag', 'v-approve');
	git('tag', 'v-decline');
	const a = await subscribe(A);

	const approved = deleteTag('v-approve');
	const first = await a.next(0);
	assert.equal(first.toolId, 'git_tag');
	assert.equal(first.approvalClass, 'destructive');
	assert.ok(tags().includes('v-approve'), 'nothing happens before the answer');
	assert.deepEqual(await a.answer(first.requestId, 'approve'), { accepted: true });
	assert.equal((await approved.result()).success, true);

	const declined = deleteTag('v-decline');
	const second = await a.next(1);
	await a.answer(second.requestId, 'decline');
	assert.equal((await declined.result()).failure?.denial, 'declined');
	assert.deepEqual(tags().filter(t => t.startsWith('v-')), ['v-decline']);

	// A worker's own copy of the approval module takes no answers.
	await assert.rejects(daemon.router.request('session', 'approval.answer', { requestId: 'x', decision: 'approve' }, { shared: true }), /main thread/);
	await detach(a);
});

test("With no subscriber B is denied as 'no-client' and the tag remains", { timeout: 60_000 }, async () => {
	git('tag', 'v-nobody');
	const result = await deleteTag('v-nobody').result();
	assert.equal(result.success, false);
	assert.equal(result.failure?.denial, 'no-client');
	assert.ok(tags().includes('v-nobody'));
});

test("Closing B's call, and terminating B's worker, each send A a cancel frame", { timeout: 60_000 }, async () => {
	git('tag', 'v-keep');
	const a = await subscribe(A);

	const closed = deleteTag('v-keep');
	const first = await a.next(0);
	closed.cancel();
	await until(() => a.cancels().includes(`${first.requestId}:cancelled`), 'the closed call\'s prompt is cancelled');

	const killed = deleteTag('v-keep');
	const second = await a.next(1);
	const { threadId } = daemon.pool.sessions().find(w => w.session?.label === B.label)!;
	await daemon.pool.liveWorkers().find(w => w.threadId === threadId)!.worker.terminate();
	await until(() => a.cancels().includes(`${second.requestId}:cancelled`), 'the terminated worker\'s prompt is cancelled');
	await killed.done;

	assert.deepEqual(await a.answer(second.requestId, 'approve'), { accepted: false });
	assert.ok(tags().includes('v-keep'));
	await detach(a);
});

test('A client subscribing while B waits gets the request replayed; a second answer is not accepted', { timeout: 60_000 }, async () => {
	git('tag', 'v-replay');
	const a = await subscribe(A);
	const call = deleteTag('v-replay');
	const asked = await a.next(0);
	// The late subscriber is the caller itself: its own waiting call does not hold its answer back.
	const b = await subscribe(B);
	assert.equal((await b.next(0)).requestId, asked.requestId);
	assert.deepEqual(await b.answer(asked.requestId, 'approve'), { accepted: true });
	assert.deepEqual(await a.answer(asked.requestId, 'decline'), { accepted: false });
	assert.equal((await call.result()).success, true);
	assert.ok(!tags().includes('v-replay'));
	await detach(a, b);
});

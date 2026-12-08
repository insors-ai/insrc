/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Bugfix 276a059d, task t2: the worker's approval gate and its main-thread host, over real message channels
 * with the real broker.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MessageChannel } from 'node:worker_threads';

import { ApprovalBroker } from '../../approval-broker.js';
import type { ApprovalFrame } from '../../approval-broker.js';
import { APPROVAL_ASK_OP, APPROVAL_CANCEL_OP, ApprovalHubHost, MAX_REMEMBERED_SETTLED, hubApprovalGate } from '../approval-hub.js';
import { HubClient, serveHub } from '../channel.js';
import type { ApprovalRequest } from '../../tools/types.js';

const request = (requestId: string): ApprovalRequest => ({
	requestId, toolId: 'git_tag', approvalClass: 'destructive', repoPath: '/repo', arguments: {},
	preview: { title: 'git_tag', content: '' }, reason: 'test', expiresAt: new Date(Date.now() + 60_000).toISOString(),
});

async function until(condition: () => boolean, what: string): Promise<void> {
	const end = Date.now() + 5_000;
	while (!condition()) {
		if (Date.now() > end) assert.fail(`timed out waiting until ${what}`);
		await new Promise(r => setTimeout(r, 5));
	}
}

/** A broker with one subscriber, served to any number of channels. */
function exchange() {
	const broker = new ApprovalBroker();
	const host = new ApprovalHubHost(broker);
	const frames: ApprovalFrame[] = [];
	broker.subscribe(frame => frames.push(frame));
	const open: (() => void)[] = [];
	const connect = () => {
		const { port1, port2 } = new MessageChannel();
		const stop = serveHub(port1, host.handlers(port1));
		const hub = new HubClient(port2);
		open.push(() => { stop(); port1.close(); port2.close(); });
		return { main: port1, worker: port2, hub, gate: hubApprovalGate(hub) };
	};
	return { broker, host, frames, connect, close: () => { for (const c of open) c(); } };
}

const shown = (frames: ApprovalFrame[]): string[] => frames.flatMap(f => f.type === 'request' ? [f.request.requestId] : []);
const closed = (frames: ApprovalFrame[]): string[] => frames.flatMap(f => f.type === 'cancel' ? [`${f.requestId}:${f.reason}`] : []);

test("The proxy resolves the broker's outcome and never rejects", { timeout: 10_000 }, async () => {
	const x = exchange();
	try {
		const { gate } = x.connect();
		const approved = gate.ask(request('a'));
		const declined = gate.ask(request('d'));
		await until(() => x.broker.pendingCount === 2, 'both are pending');
		x.broker.answer('a', 'approve');
		x.broker.answer('d', 'decline');
		assert.deepEqual(await approved, { requestId: 'a', decision: 'approve' });
		assert.equal(await declined, 'declined');
		// A request that cannot cross threads is a denial, not a rejection.
		assert.equal(await gate.ask({ ...request('u'), arguments: { fn: () => 1 } }), 'no-client');
		// A host that fails is a denial too.
		const { port1, port2 } = new MessageChannel();
		const stop = serveHub(port1, { [APPROVAL_ASK_OP]: () => { throw new Error('boom'); } });
		assert.equal(await hubApprovalGate(new HubClient(port2)).ask(request('e')), 'no-client');
		stop(); port1.close(); port2.close();
	} finally { x.close(); }
});

test("A closed channel resolves 'no-client'", { timeout: 10_000 }, async () => {
	const x = exchange();
	try {
		const early = x.connect();
		const waiting = early.gate.ask(request('w'));
		await until(() => x.broker.pendingCount === 1, 'it is pending');
		early.main.close();
		assert.equal(await waiting, 'no-client', 'the channel closed while it waited');
		assert.equal(await early.gate.ask(request('late')), 'no-client', 'and it was already closed');
		// The main thread's end gives the request up too: nothing is left for a person to answer.
		await until(() => x.broker.pendingCount === 0, 'nothing is left pending');
		assert.deepEqual(closed(x.frames), ['w:cancelled'], 'the prompt was closed');
		assert.deepEqual(x.broker.answer('w', 'approve'), { accepted: false }, 'a later answer is refused');
	} finally { x.close(); }
});

test('Abort before the reply sends cancel, and a cancel ahead of its ask still cancels', { timeout: 10_000 }, async () => {
	const x = exchange();
	try {
		const { gate, hub } = x.connect();
		const abort = new AbortController();
		const given = gate.ask(request('g'), abort.signal);
		await until(() => x.broker.pendingCount === 1, 'it is pending');
		abort.abort();
		assert.equal(await given, 'cancelled');
		assert.deepEqual(closed(x.frames), ['g:cancelled'], 'the prompt was closed');
		assert.equal(await gate.ask(request('n'), abort.signal), 'cancelled', 'an abandoned call asks nothing');

		hub.send(APPROVAL_CANCEL_OP, { requestId: 'first' });
		assert.equal(await hub.request(APPROVAL_ASK_OP, request('first')), 'cancelled');
		assert.deepEqual(shown(x.frames), ['g'], 'neither of the last two was shown');
		assert.equal(x.broker.pendingCount, 0);
	} finally { x.close(); }
});

test("Reclaiming a channel cancels only that channel's requests", { timeout: 10_000 }, async () => {
	const x = exchange();
	try {
		const one = x.connect();
		const two = x.connect();
		const gone = one.gate.ask(request('one'));
		const kept = two.gate.ask(request('two'));
		await until(() => x.broker.pendingCount === 2, 'both are pending');
		x.host.reclaim(one.main);
		assert.equal(await gone, 'cancelled');
		assert.deepEqual(closed(x.frames), ['one:cancelled']);
		assert.equal(x.broker.pendingCount, 1);
		x.broker.answer('two', 'approve');
		assert.deepEqual(await kept, { requestId: 'two', decision: 'approve' });
		// Whatever still arrives from the reclaimed channel is not shown.
		assert.equal(await one.gate.ask(request('after')), 'cancelled');
		assert.deepEqual(shown(x.frames), ['one', 'two']);
	} finally { x.close(); }
});

test('A cancel that crosses its reply is not kept, and no early cancel is forgotten', { timeout: 10_000 }, async () => {
	const x = exchange();
	try {
		const { gate, hub, main } = x.connect();
		const settled = gate.ask(request('s'));
		await until(() => x.broker.pendingCount === 1, 'it is pending');
		x.broker.answer('s', 'approve');
		await settled;
		hub.send(APPROVAL_CANCEL_OP, { requestId: 's' });
		const early = Array.from({ length: MAX_REMEMBERED_SETTLED * 2 }, (_, i) => `c${i}`);
		for (const requestId of early) hub.send(APPROVAL_CANCEL_OP, { requestId });
		// The oldest is asked first: it is still remembered, however many came after it.
		assert.equal(await hub.request(APPROVAL_ASK_OP, request('c0')), 'cancelled');
		assert.equal(x.host._unmatchedCancelsForTests(main), early.length - 1, 'the late cancel of s was not kept');
		for (const requestId of early.slice(1)) assert.equal(await hub.request(APPROVAL_ASK_OP, request(requestId)), 'cancelled');
		assert.equal(x.host._unmatchedCancelsForTests(main), 0);
		assert.deepEqual(shown(x.frames), ['s'], 'none of the cancelled requests was shown');
	} finally { x.close(); }
});

/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Epic e1bfe4a4, Story s5, Task t1 (contract sc6): the step-state store
 * remembers a token whose run finished or expired, so read and take report
 * which it was; a superseded or evicted token stays unknown; miss records are
 * pruned after 7 days or beyond 1,000 per kind; the hub passes a miss through.
 *
 * Run: npx tsx --test src/daemon/threads/__tests__/step-state-misses.test.ts
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MessageChannel } from 'node:worker_threads';

import { HubClient, serveHub } from '../channel.js';
import { HubStepStateStore, LocalStepStateStore, MAX_MISS_RECORDS, MISS_RETENTION_MS, stepStateHubHandlers } from '../step-state.js';

const HOUR = 60 * 60 * 1_000;

test('finished, expired, evicted and pruned lookups', async () => {
	let t = 1_000_000;
	const s = new LocalStepStateStore(() => t);

	// Finished: release, then read; a consumed take, then take again.
	const released = await s.mint('workflow', { n: 1 });
	await s.release('workflow', released);
	assert.deepEqual(await s.read('workflow', released), { error: 'step-finished', token: released });
	const taken = await s.mint('security-review', { n: 2 });
	assert.deepEqual((await s.take('security-review', taken) as { payload?: unknown }).payload, { n: 2 });
	assert.deepEqual(await s.take('security-review', taken), { error: 'step-finished', token: taken });

	// Expired: swept by a later mint past the TTL, with the time it was last touched.
	const touched = t;
	const swept = await s.mint('analyze', { n: 3 });
	t += HOUR + 1;
	await s.mint('analyze', { trigger: true });
	assert.deepEqual(await s.read('analyze', swept), { error: 'step-expired', token: swept, touchedAt: new Date(touched).toISOString() });
	// take of an entry past its TTL reports it expired, not finished.
	const stale = await s.mint('security-review', { n: 4 });
	t += HOUR + 1;
	assert.equal((await s.take('security-review', stale) as { error?: string }).error, 'step-expired');

	// Superseded by update: unknown, as today.
	const first = await s.mint('workflow', { turn: 1 });
	const second = await s.update('workflow', first, { turn: 2 });
	assert.equal(await s.read('workflow', first), undefined);
	assert.notEqual(await s.read('workflow', second), undefined);

	// LRU-evicted: unknown, no record.
	const lru = new LocalStepStateStore(() => t);
	const oldest = await lru.mint('analyze', { i: 0 });
	for (let i = 1; i <= 100; i++) { t += 1; await lru.mint('analyze', { i }); }
	assert.equal(await lru.read('analyze', oldest), undefined, 'an evicted token is unknown');

	// Never issued: unknown.
	assert.equal(await s.read('workflow', 'never-issued-token-xxxxx'), undefined);

	// Pruned past the retention period.
	const aged = new LocalStepStateStore(() => t);
	const old = await aged.mint('workflow', { old: true });
	await aged.release('workflow', old);
	t += MISS_RETENTION_MS + 1;
	assert.equal(await aged.read('workflow', old), undefined, 'a miss record past 7 days is gone');

	// Pruned beyond the per-kind cap, oldest first; other kinds untouched.
	const capped = new LocalStepStateStore(() => t);
	const other = await capped.mint('analyze', { other: true });
	await capped.release('analyze', other);
	const tokens: string[] = [];
	for (let i = 0; i <= MAX_MISS_RECORDS; i++) { t += 1; const tok = await capped.mint('workflow', { i }); await capped.release('workflow', tok); tokens.push(tok); }
	assert.equal(await capped.read('workflow', tokens[0]!), undefined, 'the oldest record beyond the cap is pruned');
	assert.deepEqual(await capped.read('workflow', tokens[1]!), { error: 'step-finished', token: tokens[1] });
	assert.deepEqual(await capped.read('analyze', other), { error: 'step-finished', token: other }, 'another kind keeps its records');
});

test('hub round trip returns the same miss', async () => {
	const local = new LocalStepStateStore();
	const { port1, port2 } = new MessageChannel();
	const stop = serveHub(port1, stepStateHubHandlers(local));
	const worker = new HubStepStateStore(new HubClient(port2));
	try {
		const token = await worker.mint('workflow', { n: 1 });
		await worker.release('workflow', token);
		const viaHub = await worker.read('workflow', token);
		assert.deepEqual(viaHub, await local.read('workflow', token));
		assert.deepEqual(viaHub, { error: 'step-finished', token });
		const once = await worker.mint('security-review', { n: 2 });
		await worker.take('security-review', once);
		assert.deepEqual(await worker.take('security-review', once), { error: 'step-finished', token: once });
	} finally {
		stop();
		port1.close();
		port2.close();
	}
});

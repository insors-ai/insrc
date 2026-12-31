import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { LIFECYCLE_TABLE, nextLifecycle } from '../lifecycle.js';
import { IllegalTransitionError } from '../types.js';
import type { Actor, Lifecycle, Status } from '../types.js';
import { emptyLifecycle } from '../decode.js';

const by: Actor = { id: 'github:alice', kind: 'person', properties: {} };
const H = '0123456789abcdef';
const at = '2026-12-28T00:00:00.000Z';
const amd = { entityId: `AMD-${H}-1`, type: 'AMD', relation: 'derived-from' as const };
const lld = (status: Status, rest: Partial<Lifecycle> = {}) => ({ id: `LLD-${H}-s1`, lifecycle: { ...emptyLifecycle(2), status, ...rest } });

describe('lifecycle: drift flags on completed records', () => {
	it('mark-stale / ack-stale from completed keep status; withdrawn and superseded refuse', () => {
		assert.ok(LIFECYCLE_TABLE['mark-stale'].from.includes('completed'));
		assert.ok(LIFECYCLE_TABLE['ack-stale'].from.includes('completed'));

		const flagged = nextLifecycle(lld('completed'), 'mark-stale', by, at, { upstream: { upstream: amd, upstreamRevision: 1 } });
		assert.equal(flagged.status, 'completed');
		assert.deepEqual(flagged.stale, { upstream: amd, upstreamRevision: 1, since: at });

		const acked = nextLifecycle(lld('completed', { stale: flagged.stale }), 'ack-stale', by, at, { reason: 'checked: still holds' });
		assert.equal(acked.status, 'completed');
		assert.equal(acked.stale, undefined);

		for (const ended of ['withdrawn', 'superseded'] as const) {
			assert.throws(() => nextLifecycle(lld(ended), 'mark-stale', by, at, { upstream: { upstream: amd, upstreamRevision: 1 } }), IllegalTransitionError, ended);
			assert.throws(() => nextLifecycle(lld(ended, { stale: flagged.stale }), 'ack-stale', by, at, { reason: 'r' }), IllegalTransitionError, ended);
		}
	});
});

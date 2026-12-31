import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { nextLifecycle, transition } from '../lifecycle.js';
import { IllegalTransitionError } from '../types.js';
import type { Actor, Lifecycle, Status } from '../types.js';
import { emptyLifecycle } from '../decode.js';

const by: Actor = { id: 'github:alice', kind: 'person', properties: {} };
const rev: Actor = { id: 'insrc:daemon', kind: 'system', properties: {} };
const ref = { entityId: 'ISSUE-0123456789abcdef-1', type: 'ISSUE', relation: 'cites' as const };
const H = '0123456789abcdef';
const at = '2026-10-21T00:00:00.000Z';

const lcOf = (status: Status, rest: Partial<Lifecycle> = {}): Lifecycle => ({ ...emptyLifecycle(3), status, ...rest });
const art = (kind: string, lifecycle: Lifecycle) => ({ id: kind === 'DEF' || kind === 'HLD' ? `${kind}-${H}` : `${kind}-${H}-s1`, lifecycle });

describe('transition', () => {
	it('sets approval, review, signoff and stale as the table says and refuses a missing detail', async () => {
		const reviewed = nextLifecycle(art('LLD', lcOf('draft')), 'review', rev, at, { review: { reviewer: rev, party: 'daemon', verdict: 'pass', counts: { high: 0 } } });
		assert.equal(reviewed.status, 'draft');
		assert.equal(reviewed.review?.revision, 3);
		assert.equal(reviewed.review?.verdict, 'pass');
		assert.throws(() => nextLifecycle(art('LLD', lcOf('draft')), 'review', rev, at), IllegalTransitionError);

		const approved = nextLifecycle(art('PLAN', lcOf('draft')), 'approve', by, at);
		assert.equal(approved.status, 'approved');
		assert.deepEqual(approved.approval, { revision: 3, by, at });

		const opened = nextLifecycle(art('PLAN', approved), 'open-signoff', by, at, { request: ref });
		assert.equal(opened.status, 'in-signoff');
		assert.equal(opened.signoffs.length, 1);
		assert.equal(opened.signoffs[0]?.state, 'open');
		assert.throws(() => nextLifecycle(art('PLAN', approved), 'open-signoff', by, at), IllegalTransitionError);
		const done = nextLifecycle(art('PLAN', opened), 'signed-off', by, at);
		assert.equal(done.status, 'signed-off');
		assert.equal(done.signoffs[0]?.state, 'completed');
		assert.equal(nextLifecycle(art('PLAN', opened), 'signoff-changes', by, at).status, 'changes-requested');
		assert.throws(() => nextLifecycle(art('PLAN', approved), 'signed-off', by, at), IllegalTransitionError);

		const stale = nextLifecycle(art('PLAN', approved), 'mark-stale', by, at, { upstream: { upstream: ref, upstreamRevision: 4 } });
		assert.equal(stale.status, 'approved');
		assert.equal(stale.stale?.upstreamRevision, 4);
		assert.throws(() => nextLifecycle(art('PLAN', approved), 'mark-stale', by, at), IllegalTransitionError);
		assert.throws(() => nextLifecycle(art('PLAN', approved), 'ack-stale', by, at, { reason: 'r' }), IllegalTransitionError);
		assert.equal(nextLifecycle(art('PLAN', stale), 'ack-stale', by, at, { reason: 'checked' }).stale, undefined);
		assert.throws(() => nextLifecycle(art('PLAN', stale), 'ack-stale', by, at), IllegalTransitionError);

		assert.throws(() => nextLifecycle(art('PLAN', approved), 'withdraw', by, at), IllegalTransitionError);
		assert.throws(() => nextLifecycle(art('PLAN', approved), 'supersede', by, at), IllegalTransitionError);
		assert.throws(() => nextLifecycle(art('PLAN', approved), 'reject', by, at, { reason: ' ' }), IllegalTransitionError);
		assert.throws(() => nextLifecycle(art('PLAN', approved), 'update' as never, by, at), IllegalTransitionError);
		assert.equal(nextLifecycle(art('PLAN', approved), 'complete', by, at).status, 'completed');
		assert.equal(nextLifecycle(art('PLAN', lcOf('draft')), 'complete', by, at, { cascade: true }).status, 'completed');
		assert.throws(() => nextLifecycle(art('PLAN', lcOf('draft')), 'complete', by, at), IllegalTransitionError);
		assert.equal(nextLifecycle(art('PLAN', lcOf('completed')), 'reopen', by, at).status, 'draft');

		// a detail with the wrong shape is refused like a missing one
		assert.throws(() => nextLifecycle(art('LLD', lcOf('draft')), 'review', rev, at, { review: {} as never }), IllegalTransitionError);
		assert.throws(() => nextLifecycle(art('PLAN', approved), 'supersede', by, at, { supersededBy: {} as never }), IllegalTransitionError);
		assert.throws(() => nextLifecycle(art('PLAN', approved), 'open-signoff', by, at, { request: { entityId: '' } as never }), IllegalTransitionError);
		assert.throws(() => nextLifecycle(art('PLAN', approved), 'mark-stale', by, at, { upstream: { upstream: ref, upstreamRevision: 1.5 } }), IllegalTransitionError);

		// the async form reads the clock
		assert.equal((await transition(art('PLAN', lcOf('draft')), 'approve', by)).status, 'approved');
	});

	it('human approval needs no automated review and preserves historical review metadata', () => {
        for (const kind of ['DEF', 'HLD', 'LLD', 'PLAN', 'ISSUE', 'SPEC']) {
            const draft = lcOf('draft');
            assert.equal(nextLifecycle(art(kind, draft), 'approve', by, at).status, 'approved');
            const historical = lcOf('draft', { review: { revision: 2, reviewer: rev, party: 'daemon', verdict: 'block', counts: {}, at } });
            const result = nextLifecycle(art(kind, historical), 'approve', by, at);
            assert.equal(result.status, 'approved');
            assert.deepEqual(result.review, historical.review);
            assert.equal(result.approval?.override, undefined);
        }
    });
});

describe('approve with a deferral, and resume', () => {
	const issue = (lifecycle: Lifecycle) => ({ id: `ISSUE-${H}`, lifecycle });

	it('approve with detail.defer sets approval.deferral; resume clears it; resume without a deferral is refused', () => {
		const deferred = nextLifecycle(issue(lcOf('draft')), 'approve', by, at, { defer: { reason: 'not now' } });
		assert.equal(deferred.status, 'approved');
		assert.deepEqual(deferred.approval, { revision: 3, by, at, deferral: { reason: 'not now' } });

		const plain = nextLifecycle(issue(lcOf('draft')), 'approve', by, at);
		assert.deepEqual(plain.approval, { revision: 3, by, at }, 'approve without defer is unchanged');

		const both = nextLifecycle(issue(lcOf('draft')), 'approve', by, at, { defer: { reason: 'later' }, override: { reason: 'review blocked' } });
		assert.deepEqual(both.approval?.override, { reason: 'review blocked' }, 'the override is kept beside the deferral');
		assert.deepEqual(both.approval?.deferral, { reason: 'later' });

		const resumed = nextLifecycle(issue(deferred), 'resume', by, at);
		assert.equal(resumed.status, 'approved');
		assert.deepEqual(resumed.approval, { revision: 3, by, at }, 'resume removes only the deferral');

		assert.throws(() => nextLifecycle(issue(plain), 'resume', by, at), IllegalTransitionError);
		assert.throws(() => nextLifecycle(issue(resumed), 'resume', by, at), IllegalTransitionError);
		assert.throws(() => nextLifecycle(issue(lcOf('draft')), 'resume', by, at), IllegalTransitionError);
	});

	it('refuses a blank defer reason and a deferral on anything but an ISSUE', () => {
		assert.throws(() => nextLifecycle(issue(lcOf('draft')), 'approve', by, at, { defer: { reason: '  ' } }), IllegalTransitionError);
		assert.throws(() => nextLifecycle(art('PLAN', lcOf('draft')), 'approve', by, at, { defer: { reason: 'later' } }), IllegalTransitionError);
	});
});

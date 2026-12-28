import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { LIFECYCLE_OPERATIONS, LIFECYCLE_TABLE, assertLegalStatusChange, checkHeadIntegrity, contentHash, nextLifecycle } from '../lifecycle.js';
import type { LifecycleOperation } from '../lifecycle.js';
import { IllegalTransitionError } from '../types.js';
import type { Actor, Lifecycle, Operation, Status } from '../types.js';
import { emptyLifecycle } from '../decode.js';

const STATUSES: readonly Status[] = ['draft', 'pending-review', 'approved', 'in-signoff', 'changes-requested', 'signed-off', 'rejected', 'completed', 'withdrawn', 'superseded'];
const by: Actor = { id: 'github:alice', kind: 'person', properties: {} };
const ref = { entityId: 'x', type: 'ISSUE', relation: 'cites' as const };

describe('lifecycle table', () => {
	it('every lifecycle operation from every status lands where the closed table says or throws IllegalTransitionError', () => {
		assert.equal(LIFECYCLE_OPERATIONS.length, 16);
		assert.equal(STATUSES.length, 10);
		for (const op of LIFECYCLE_OPERATIONS) {
			for (const from of STATUSES) {
				const step = LIFECYCLE_TABLE[op];
				const legal = step.from.includes(from);
				const target = step.to === 'same' ? from : step.to;
				const label = `${op} from ${from}`;
				if (legal) assert.doesNotThrow(() => assertLegalStatusChange(from, target, op), label);
				else assert.throws(() => assertLegalStatusChange(from, target, op), IllegalTransitionError, label);
				for (const to of STATUSES) {
					if (legal && to === target) continue;
					assert.throws(() => assertLegalStatusChange(from, to, op), IllegalTransitionError, `${label} to ${to}`);
				}
			}
		}
		assert.throws(() => assertLegalStatusChange('draft', 'draft', 'create' as LifecycleOperation), IllegalTransitionError);
		// the cascade lets complete start from any non-terminal status, and nothing else
		assert.doesNotThrow(() => assertLegalStatusChange('draft', 'completed', 'complete', true));
		assert.throws(() => assertLegalStatusChange('withdrawn', 'completed', 'complete', true), IllegalTransitionError);
		// with no operation any step of the table will do, and staying put is fine
		assert.doesNotThrow(() => assertLegalStatusChange('draft', 'approved'));
		assert.doesNotThrow(() => assertLegalStatusChange('approved', 'approved'));
		assert.throws(() => assertLegalStatusChange('draft', 'completed'), IllegalTransitionError);
		// nextLifecycle agrees with the table for every operation that needs no detail beyond a reason
		const lc: Lifecycle = emptyLifecycle(1);
		for (const from of STATUSES) {
			const base = { id: 'PLAN-0123456789abcdef-s1', lifecycle: { ...lc, status: from } };
			const legal = LIFECYCLE_TABLE['withdraw'].from.includes(from);
			const call = () => nextLifecycle(base, 'withdraw', by, 't', { reason: 'r' });
			if (legal) assert.equal(call().status, 'withdrawn'); else assert.throws(call, IllegalTransitionError);
		}
		assert.equal(nextLifecycle({ id: 'PLAN-0123456789abcdef-s1', lifecycle: { ...lc, status: 'approved' } }, 'supersede', by, 't', { supersededBy: ref }).status, 'superseded');
	});
});

describe('Operation union', () => {
	it("includes 'correct' as a valid literal", () => {
		const op: Operation = 'correct';
		assert.equal(op, 'correct');
	});
});

describe("the 'correct' lifecycle operation", () => {
	it("LIFECYCLE_TABLE['correct'].from equals NON_TERMINAL and .to equals 'draft'", () => {
		// NON_TERMINAL is private to lifecycle.ts; 'withdraw'/'supersede' share that same array ('mark-stale'/'ack-stale' also allow 'completed').
		assert.deepEqual(LIFECYCLE_TABLE['correct'].from, LIFECYCLE_TABLE['withdraw'].from);
		// 'draft', not 'same': a hash-mismatch means the content under any existing approval/review could not be
		// verified as what was actually certified, so 'correct' can never preserve that decision over content it did
		// not itself verify (code review finding 2) -- it returns to draft for a fresh one, like a content change.
		assert.equal(LIFECYCLE_TABLE['correct'].to, 'draft');
	});

	it("nextLifecycle(op='correct') recomputes revision.contentHash from a's OWN description/payload (never a caller-supplied value), drops any stale approval/review, and checkHeadIntegrity reports {ok:true} afterward", () => {
		const lc: Lifecycle = {
			...emptyLifecycle(1), status: 'approved', revision: { number: 1, contentHash: 'stale-hash-from-before-a-hand-edit', at: 't0', by },
			approval: { revision: 1, by, at: 't0' },
			review: { revision: 1, reviewer: by, party: 'controller', verdict: 'pass', counts: {}, at: 't0' },
		};
		const description = 'a task description';
		const payload = { body: { summary: 'the corrected body' }, citations: [] };
		// `a` carries the artifact's own real description/payload directly -- the same way LifecycleService.apply() already
		// passes its own `head` (an Artifact<HeadPayload>) to nextLifecycle for every other operation.
		const base = { id: 'TASK-0123456789abcdef-s1-t1', lifecycle: lc, description, payload };
		const next = nextLifecycle(base, 'correct', by, 't1');
		assert.equal(next.status, 'draft', "a correction never resumes a prior approval over content it could not itself verify");
		assert.equal(next.approval, undefined, 'the stale approval is dropped, not carried forward over re-hashed content');
		assert.equal(next.review, undefined, 'the stale review is dropped for the same reason');
		assert.equal(next.revision.number, 2);
		assert.equal(next.revision.contentHash, contentHash(description, payload));
		assert.equal(checkHeadIntegrity({ description, payload, lifecycle: next }).ok, true);
	});

	it("nextLifecycle(op='correct') without a's description/payload throws IllegalTransitionError", () => {
		const base = { id: 'TASK-0123456789abcdef-s1-t1', lifecycle: { ...emptyLifecycle(1), status: 'approved' } };
		assert.throws(() => nextLifecycle(base, 'correct', by, 't1'), IllegalTransitionError);
	});
});

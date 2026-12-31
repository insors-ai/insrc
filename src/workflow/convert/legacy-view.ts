/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The delivery facts of every legacy head, computed from the stamps themselves: the BEFORE snapshot of the conversion.
 * The delivery reader reads the lifecycle once the reader group is done, so the old reader's rules live here, once,
 * and go with the conversion. Pure: no file is read or written, and nothing throws on a malformed head.
 *
 * The rules are those of the old reader (`approvalOf` in delivery/load.ts, the gate pass in delivery/gate.ts):
 * approval is `meta.approvedAt` or `status: approved` (rejection likewise), a flat AMD record is read at its top
 * level, a design artifact's review is `meta.review` with malformed findings dropped, resolutions applied and
 * historical verdicts retained. Reviews are informational in both snapshots, regardless of approval or override.
 * Two departures (Story e1bfe4a4 s4): a flat amendment with `status: applied` reads as approved (the old reader read it as
 * pending), because the conversion converts it as approved; and a head with no legacy stamp that already carries a lifecycle
 * (a repository written in the new shape but without its marker) is read from that lifecycle, as the head migration keeps it.
 */

import { effectiveReviewVerdict } from '../review-history/review/resolve.js';
import type { Finding, ReviewReport } from '../review-history/review/types.js';
import type { ReviewResolution } from '../types.js';
import { LEGACY_META_FIELDS } from './backfill.js';
import type { RawHead, UnitView } from './types.js';

const KINDS: ReadonlySet<string> = new Set(['SPEC', 'DEF', 'HLD', 'LLD', 'PLAN', 'BUILD', 'CR', 'ISSUE', 'EXT', 'AMD']);
const VERDICTS: ReadonlySet<string> = new Set(['pass', 'warn', 'block']);

type Fields = Readonly<Record<string, unknown>>;
type ReviewView = NonNullable<UnitView['review']>;

const asObject = (v: unknown): Fields | null => typeof v === 'object' && v !== null && !Array.isArray(v) ? v as Fields : null;
const asString = (v: unknown): string | null => typeof v === 'string' ? v : null;

// the statuses the sweep (sweep.ts) counts as approved or beyond when it checks a head kept its approval; a superseded or
// withdrawn head is neither approved nor rejected there, so it reads as pending here and the sweep accepts it unchanged
const APPROVED_OR_BEYOND: ReadonlySet<string> = new Set(['approved', 'in-signoff', 'changes-requested', 'signed-off', 'completed']);

/**
 * As the conversion decides. A head with a lifecycle and no legacy field left is not migrated (migrateHeads skips it), so its
 * lifecycle stands; otherwise the head migration (backfill.ts) lets a legacy stamp win and keeps the lifecycle's status only
 * when there is no stamp.
 */
function approvalOf(fields: Fields, flatAmendment: boolean): UnitView['approval'] {
	const current = asString(asObject(fields['lifecycle'])?.['status']);
	const fromLifecycle = (s: string): UnitView['approval'] => APPROVED_OR_BEYOND.has(s) ? 'approved' : s === 'rejected' ? 'rejected' : 'pending';
	if (current !== null && LEGACY_META_FIELDS.every(f => fields[f] === undefined)) return fromLifecycle(current);
	const status = asString(fields['status']);
	if (asString(fields['approvedAt']) !== null || status === 'approved' || (flatAmendment && status === 'applied')) return 'approved';
	if (asString(fields['rejectedAt']) !== null || status === 'rejected') return 'rejected';
	return current !== null ? fromLifecycle(current) : 'pending';
}

function countsOf(value: unknown): ReviewView['counts'] {
	const o = asObject(value);
	const n = (key: string): number => { const v = o?.[key]; return typeof v === 'number' && Number.isFinite(v) ? v : 0; };
	return { high: n('high'), med: n('med'), low: n('low') };
}

function wellFormedFindings(value: unknown): Finding[] | null {
	if (!Array.isArray(value)) return null;
	return value.filter((f): f is Finding => {
		const o = asObject(f);
		return o !== null && typeof o['claimId'] === 'string' && typeof o['severity'] === 'string';
	});
}

/** A design artifact's review from meta.review, with the effective verdict after the resolutions; blocking is the caller's. */
function designReview(meta: Fields): Omit<ReviewView, 'blocking'> | null {
	const review = asObject(meta['review']);
	const verdict = review === null ? null : asString(review['verdict']);
	if (review === null || verdict === null || !VERDICTS.has(verdict)) return null;
	const recorded = verdict as ReviewView['verdict'];
	const findings = wellFormedFindings(review['findings']);
	let effective = recorded;
	if (findings !== null) {
		const resolutions = asObject(meta['reviewResolutions']) as Readonly<Record<string, ReviewResolution>> | null;
		const outcome = effectiveReviewVerdict({ ...review, findings } as unknown as ReviewReport, resolutions ?? undefined);
		if (outcome === 'block') effective = 'block';
		else if (recorded === 'block') effective = 'pass';
	}
	return { verdict: recorded, effectiveVerdict: effective, counts: countsOf(review['counts']) };
}

/** The delivery facts of each head, sorted by artifact id. A file of a kind the delivery reader does not read is left out. */
export function legacyDeliveryView(heads: readonly RawHead[]): readonly UnitView[] {
	const rows = heads.flatMap(h => {
		const kind = h.artifactId.split('-')[0] ?? '';
		const top = asObject(h.json);
		if (!KINDS.has(kind) || top === null) return [];
		const isAmendment = kind === 'AMD';
		// a flat amendment keeps its stamps at the top; once converted to a head they sit in meta like any other head's
		const flat = isAmendment && asObject(top['meta']) === null;
		const meta = flat ? top : asObject(top['meta']);
		return meta === null ? [] : [{ h, kind, top, meta, flat, body: flat ? top['amendment'] : top['body'] }];
	});

	const views = rows.map((r): UnitView => {
		const approval = approvalOf(r.meta, r.flat);
		// the head migration keeps an existing lifecycle's revision; only a head without one takes meta.revision
		const lifecycleRevision = asObject(asObject(r.meta['lifecycle'])?.['revision'])?.['number'];
		const revision = typeof lifecycleRevision === 'number' ? lifecycleRevision : typeof r.meta['revision'] === 'number' ? r.meta['revision'] : null;
		const feedback = asObject(r.body)?.['feedback'];
		const openFeedback = Array.isArray(feedback) ? feedback.length : 0;
		let review: UnitView['review'] = null;
		if (r.kind === 'CR') {
			const body = asObject(r.body);
			const verdict = asString(body?.['verdict']);
			if (verdict !== null && VERDICTS.has(verdict)) {
				const v = verdict as ReviewView['verdict'];
				review = { verdict: v, effectiveVerdict: v, counts: countsOf(body?.['counts']), blocking: false };
			}
		} else if (r.kind !== 'BUILD' && r.kind !== 'AMD') {
			const d = designReview(r.meta);
			if (d !== null) review = { ...d, blocking: false };
		}
		// only a head already fully in the new shape (a lifecycle and no legacy field left) skips the review and feedback comparison;
		// a code-review record keeps its verdict in its body in both shapes, so it is always compared
		const fromLifecycle = r.kind !== 'CR' && asObject(r.meta['lifecycle']) !== null && LEGACY_META_FIELDS.every(f => r.meta[f] === undefined) && feedback === undefined;
		return { artifactId: r.h.artifactId, kind: r.kind, approval, revision, review, openFeedback, ...(fromLifecycle ? { fromLifecycle: true as const } : {}) };
	});
	return views.sort((a, b) => a.artifactId < b.artifactId ? -1 : a.artifactId > b.artifactId ? 1 : 0);
}

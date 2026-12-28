/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * S002 (Epic ide-artifact-review-panel-jetbrains-plugin) — daemon tests for
 * handleArtifactContent (t1) + the workflow.artifactContent contract (t2).
 *
 * Over a temp docs/ + .insrc/artifacts fixture (no socket): view assembly
 * (renderedMarkdown byte-equal to the .md; openQuestions from the .json;
 * approvable/blockReason from meta.review) and every failure mapping
 * (path-escape, missing .md, missing/malformed .json, repo/mdPath unresolved),
 * plus the read-only guarantee.
 *
 * Run: npx tsx --test src/workflow/__tests__/artifact-content.test.ts
 */

import { test } from 'node:test';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { handleArtifactContent, type ArtifactReviewView } from '../artifact-content.js';
import { reviewReference } from '../review-history/review/report-log.js';
import type { ReviewReport } from '../review-history/review/types.js';
import { ARTIFACTS_DIR, artifactJsonPath, buildArtifactId, lldArtifactId } from '../storage.js';
import { approvedMeta, blockedMeta, draftMeta, lifecycleMeta, recordReview, rejectedMeta, writeHead } from './lifecycle-fixtures.js';
import { checkBuildEpicImpact } from '../epic-impact-build-check.js';
import { FileSidecarStore } from '../artifact-core/sidecar-store.js';

const HASH = '1703991c69967193';
const ID = `LLD-${HASH}-s1`;
const SEG = 'E20260101abcdef12';
const MD_REL = `docs/epics/demo-${SEG}/S001/LLD.md`;
const MD_BODY = `<!-- insrc:artifact ${ID} -->\n\n# S002 demo\n\nSome **rendered** content.\n`;

interface Fixture { repo: string; mdRel: string }

function makeFixture(opts: {
	md?: string;
	json?: unknown | string | null;   // null => omit the .json
	mdRel?: string;
} = {}): Fixture {
	const repo = mkdtempSync(join(tmpdir(), 'insrc-artcontent-'));
	const mdRel = opts.mdRel ?? MD_REL;
	const mdAbs = join(repo, mdRel);
	mkdirSync(join(mdAbs, '..'), { recursive: true });
	writeFileSync(mdAbs, opts.md ?? MD_BODY);
	if (opts.json !== null) {
		const dir = join(repo, ARTIFACTS_DIR);
		mkdirSync(dir, { recursive: true });
		const content = opts.json === undefined
			? JSON.stringify({ meta: {}, body: { openQuestions: ['First?', 'Second?'] } })
			: (typeof opts.json === 'string' ? opts.json : JSON.stringify(opts.json));
		writeFileSync(join(dir, `${ID}.json`), content);
	}
	return { repo, mdRel };
}

function cleanup(repo: string): void { rmSync(repo, { recursive: true, force: true }); }

function asView(r: ArtifactReviewView | { error: string }): ArtifactReviewView {
	assert.ok(!('error' in r), `expected a view, got error: ${(r as { error?: string }).error}`);
	return r as ArtifactReviewView;
}

test('handleArtifactContent: happy path — renderedMarkdown byte-equal to the .md; kind/artifactId; openQuestions; approvable', async () => {
	const { repo, mdRel } = makeFixture();
	try {
		const v = asView((await handleArtifactContent({ repo, mdPath: mdRel }, undefined)));
		assert.equal(v.renderedMarkdown, MD_BODY);   // verbatim, no transformation (ac3/k5)
		assert.equal(v.kind, 'LLD');
		assert.equal(v.artifactId, ID);
		assert.deepEqual(v.openQuestions.map(q => q.text), ['First?', 'Second?']);
		assert.ok(v.openQuestions.every(q => q.status === 'open'));
		assert.equal(v.approvable, true);
		assert.equal(v.blockReason ?? null, null);
	} finally {
		cleanup(repo);
	}
});

test('handleArtifactContent: a historical block verdict does not block human approval', async () => {
	const review = {
		artifact: ID, stage: 'design.story', verdict: 'block' as const,
		findings: [{ claimId: 'c1', kind: 'semantic', severity: 'HIGH', premise: 'a load-bearing premise', evidence: 'e', action: 'fix it', fixability: 'manual' }],
		counts: { high: 1, med: 0, low: 0 }, reviewedAt: '2026-09-19T00:00:00.000Z', model: 'client',
	} as unknown as ReviewReport;
	const { repo, mdRel } = makeFixture({ json: { meta: blockedMeta({ report: reviewReference(ID, 'review-1') }), body: {} } });
	try {
		await recordReview(repo, ID, review, 'review-1');
		const v = asView((await handleArtifactContent({ repo, mdPath: mdRel }, undefined)));
		assert.equal(v.approvable, true);
		assert.equal(v.blockReason, undefined);
	} finally {
		cleanup(repo);
	}
});

test('handleArtifactContent: an unreadable historical report does not impose an automated approval gate', async () => {
	const { repo, mdRel } = makeFixture({ json: { meta: blockedMeta(), body: {} } });
	try {
		const v = asView((await handleArtifactContent({ repo, mdPath: mdRel }, undefined)));
		assert.equal(v.approvable, true);
		assert.equal(v.blockReason, undefined);
	} finally {
		cleanup(repo);
	}
});

test('handleArtifactContent: openQuestions absent -> empty list (not an error)', async () => {
	const { repo, mdRel } = makeFixture({ json: { meta: {}, body: {} } });
	try {
		const v = asView((await handleArtifactContent({ repo, mdPath: mdRel }, undefined)));
		assert.deepEqual(v.openQuestions, []);
	} finally {
		cleanup(repo);
	}
});

test('handleArtifactContent: mdPath escaping docs/ -> { error }, and no read outside docs/', async () => {
	const { repo } = makeFixture();
	try {
		for (const bad of ['../../etc/passwd', 'src/daemon/index.ts', '/etc/hosts']) {
			const r = (await handleArtifactContent({ repo, mdPath: bad }, undefined));
			assert.ok('error' in r, `expected error for ${bad}`);
			assert.match((r as { error: string }).error, /docs\//);
		}
	} finally {
		cleanup(repo);
	}
});

test('handleArtifactContent: missing/unreadable .md -> { error }', async () => {
	const { repo } = makeFixture();
	try {
		const r = (await handleArtifactContent({ repo, mdPath: `docs/epics/demo-${SEG}/S001/NOPE.md` }, undefined));
		assert.ok('error' in r);
	} finally {
		cleanup(repo);
	}
});

test('handleArtifactContent: missing sibling .json -> { error }', async () => {
	const { repo, mdRel } = makeFixture({ json: null });   // md present (with marker), json absent
	try {
		const r = (await handleArtifactContent({ repo, mdPath: mdRel }, undefined));
		assert.ok('error' in r);
	} finally {
		cleanup(repo);
	}
});

test('handleArtifactContent: malformed sibling .json -> { error }', async () => {
	const { repo, mdRel } = makeFixture({ json: '{ not valid json' });
	try {
		const r = (await handleArtifactContent({ repo, mdPath: mdRel }, undefined));
		assert.ok('error' in r);
	} finally {
		cleanup(repo);
	}
});

test('handleArtifactContent: repo unresolved / empty mdPath -> { error } (never a partial view)', async () => {
	const noRepo = (await handleArtifactContent({ mdPath: MD_REL }, undefined));
	assert.ok('error' in noRepo && !('artifactId' in noRepo));

	const { repo } = makeFixture();
	try {
		const noMd = (await handleArtifactContent({ repo, mdPath: '' }, undefined));
		assert.ok('error' in noMd);
		// env fallback resolves repo
		const viaEnv = (await handleArtifactContent({ mdPath: MD_REL }, repo));
		assert.ok('artifactId' in viaEnv);
	} finally {
		cleanup(repo);
	}
});

test('handleArtifactContent: a symlink under docs/ escaping the tree -> { error }, target not read', async () => {
	const { repo } = makeFixture();
	// A secret file OUTSIDE the repo, and a symlink docs/leak -> that outside dir.
	const outside = mkdtempSync(join(tmpdir(), 'insrc-outside-'));
	writeFileSync(join(outside, 'secret.md'), '<!-- insrc:artifact LLD-deadbeef-s1 -->\nSECRET');
	try {
		symlinkSync(outside, join(repo, 'docs', 'leak'), 'dir');
		// Lexically 'docs/leak/secret.md' looks under docs/, but realpath escapes.
		const r = (await handleArtifactContent({ repo, mdPath: 'docs/leak/secret.md' }, undefined));
		assert.ok('error' in r, 'a symlink escaping docs/ must be refused');
		assert.ok(!('renderedMarkdown' in r), 'the target must not be read');
	} finally {
		cleanup(repo);
		cleanup(outside);
	}
});

test('handleArtifactContent: read-only — no file created or mutated over the fixture', async () => {
	const { repo, mdRel } = makeFixture();
	try {
		const before = readdirSync(join(repo, ARTIFACTS_DIR)).sort();
		(await handleArtifactContent({ repo, mdPath: mdRel }, undefined));
		const after = readdirSync(join(repo, ARTIFACTS_DIR)).sort();
		assert.deepEqual(after, before);
	} finally {
		cleanup(repo);
	}
});

// ---------------------------------------------------------------------------
// S001/t1 (Epic build-vs-code-plugin-ui-integration, sc1) — the four STRUCTURED
// body records projected onto ArtifactReviewView. Additive + absent-safe: the
// six pre-existing members are untouched, and `=== undefined` is the single
// absence test (no null, no empty-object default, no validation).
// ---------------------------------------------------------------------------

/** A representative body carrying all four structured records. */
const FD = { commitments: [{ id: 'fr1', statement: 'the pane renders a document as structured' }] };
const ER = { entities: [{ name: 'Artifact', fields: [{ name: 'id', type: 'string' }] }] };
const UX = { type: 'AdaptiveCard', version: '1.5', body: [{ type: 'TextBlock', text: 'mock' }] };
const CO = [{ kind: 'ux-mock', relPath: 'docs/epics/demo/S001/ux-mock.html', title: 'UX mock' }];

test('t1: handleArtifactContent projects all four structured records verbatim from an HLD body carrying them', async () => {
	const { repo, mdRel } = makeFixture({
		json: { meta: {}, body: { functionalDefinition: FD, erDefinition: ER, uxDefinition: UX, companions: CO } },
	});
	try {
		const v = asView((await handleArtifactContent({ repo, mdPath: mdRel }, undefined)));
		// Verbatim: deep-equal to what the body stored, not a reshaped projection.
		assert.deepEqual(v.functionalDefinition, FD);
		assert.deepEqual(v.erDefinition, ER);
		assert.deepEqual(v.uxDefinition, UX);
		assert.deepEqual(v.companions, CO);
	} finally {
		cleanup(repo);
	}
});

test('t1: an absent body field projects as ABSENT — not null, not an empty object', async () => {
	const { repo, mdRel } = makeFixture({ json: { meta: {}, body: {} } });
	try {
		const v = asView((await handleArtifactContent({ repo, mdPath: mdRel }, undefined)));
		for (const k of ['functionalDefinition', 'erDefinition', 'sequenceDefinition', 'uxDefinition', 'companions'] as const) {
			// `=== undefined` is the single absence test, so the KEY must be absent:
			// a key present with an undefined/null/{} value would defeat it.
			assert.equal(k in v, false, `${k} must be an absent key, not a present-but-empty one`);
			assert.equal(v[k], undefined);
		}
	} finally {
		cleanup(repo);
	}
});

test('t1: a DEF body projects functionalDefinition only and never companions', async () => {
	const { repo, mdRel } = makeFixture({ json: { meta: {}, body: { functionalDefinition: FD } } });
	try {
		const v = asView((await handleArtifactContent({ repo, mdPath: mdRel }, undefined)));
		assert.deepEqual(v.functionalDefinition, FD);
		assert.equal('companions' in v, false, 'nothing is backfilled for a record the body does not carry');
		assert.equal('erDefinition' in v, false);
		assert.equal('sequenceDefinition' in v, false);
		assert.equal('uxDefinition' in v, false);
	} finally {
		cleanup(repo);
	}
});

test('t1: a PLAN body\'s functionalDefinition projects too — the field is not gated on kind', async () => {
	const planId = `PLAN-${HASH}-s1`;
	const mdRel = `docs/epics/demo-${SEG}/S001/PLAN.md`;
	const repo = mkdtempSync(join(tmpdir(), 'insrc-artcontent-plan-'));
	try {
		const mdAbs = join(repo, mdRel);
		mkdirSync(join(mdAbs, '..'), { recursive: true });
		writeFileSync(mdAbs, `<!-- insrc:artifact ${planId} -->\n\n# plan\n`);
		const dir = join(repo, ARTIFACTS_DIR);
		mkdirSync(dir, { recursive: true });
		writeFileSync(join(dir, `${planId}.json`), JSON.stringify({ meta: {}, body: { functionalDefinition: FD } }));

		const v = asView((await handleArtifactContent({ repo, mdPath: mdRel }, undefined)));
		assert.equal(v.kind, 'PLAN');
		assert.deepEqual(v.functionalDefinition, FD, 'a PLAN projects functionalDefinition like any other kind');
	} finally {
		cleanup(repo);
	}
});

test('t1: the six pre-existing ArtifactReviewView members keep their names, types and meanings', async () => {
	const { repo, mdRel } = makeFixture({
		json: { meta: {}, body: { openQuestions: ['First?'], erDefinition: ER } },
	});
	try {
		const v = asView((await handleArtifactContent({ repo, mdPath: mdRel }, undefined)));
		// Widening the view must not disturb any original member.
		assert.equal(typeof v.artifactId, 'string');
		assert.equal(v.artifactId, ID);
		assert.equal(typeof v.kind, 'string');
		assert.equal(v.kind, 'LLD');
		assert.equal(v.renderedMarkdown, MD_BODY);          // still byte-verbatim
		assert.deepEqual(v.openQuestions.map(q => q.text), ['First?']);
		assert.equal(typeof v.approvable, 'boolean');
		assert.equal(v.approvable, true);
		assert.equal(v.blockReason ?? null, null);
	} finally {
		cleanup(repo);
	}
});

test('t1: source-scan — the daemon handler map registers no new method; workflow.artifactContent is the single read path', () => {
	const src = readFileSync(join(import.meta.dirname, '..', '..', 'daemon', 'handler-runtime.ts'), 'utf8');   // the handler map (Epic 86197ac6 s2/t1)
	const regs = src.match(/'workflow\.artifactContent':/g) ?? [];
	assert.equal(regs.length, 1, 'exactly one workflow.artifactContent registration — the widening adds no IPC method');
	for (const invented of ['workflow.artifactStructured', 'workflow.artifactCompanions', 'workflow.artifactDefinitions']) {
		assert.equal(src.includes(`'${invented}'`), false, `no new read method (${invented}) may be introduced`);
	}
});

test('t1: a malformed structured record travels through rather than failing the read', async () => {
	// Shape-invalid on every record: wrong types, unknown members, a scalar where
	// an object belongs. The read must still succeed — a malformed record cannot
	// refuse to open a document (the surface degrades, it does not go blank).
	const junk = {
		functionalDefinition: { commitments: 'not-an-array', unexpected: 1 },
		erDefinition:         42,
		uxDefinition:         { type: 'NotACard' },
		companions:           [{ relPath: 7 }, 'not-an-object'],
	};
	const { repo, mdRel } = makeFixture({ json: { meta: {}, body: junk } });
	try {
		const r = (await handleArtifactContent({ repo, mdPath: mdRel }, undefined));
		assert.ok(!('error' in r), 'a malformed structured record must not fail the read');
		const v = asView(r);
		assert.equal(v.renderedMarkdown, MD_BODY, 'the body still reads verbatim');
		// Verbatim pass-through: no validation, no coercion, no stripping.
		assert.deepEqual(v.functionalDefinition as unknown, junk.functionalDefinition);
		assert.deepEqual(v.erDefinition as unknown, junk.erDefinition);
		assert.deepEqual(v.uxDefinition as unknown, junk.uxDefinition);
		assert.deepEqual(v.companions as unknown, junk.companions);
	} finally {
		cleanup(repo);
	}
});

// ---------------------------------------------------------------------------
// S003/t1 (Epic build-vs-code-plugin-ui-integration, AMD-bfe98ff7f97178cf-1) —
// `sequenceDefinition` joins sc1's projection as a FIFTH structured record.
//
// WHY the field exists: three daemon renderers all stamp kind:'diagram-mermaid'
// (companion/render.ts:104 ER, :205 sequence, :243 component), so a companion
// ref cannot identify which record drew it. Projecting only `erDefinition` left
// the MAJORITY of real diagram documents undrawable by a review surface.
//
// The amendment is additive on exactly the terms the existing four use, so the
// tests below assert the same three properties the S001 suite does — verbatim
// projection, absent-key absence, and no change to any existing member — with
// the verbatim case driven by a REAL ledger record rather than a hand-invented
// one, because a fixture that happens to round-trip proves less than the actual
// shape a producer emits.
// ---------------------------------------------------------------------------

/** The real sequence record this Epic's own S002 LLD carries: the counterexample
 *  that motivated the amendment (a 'Sequence diagram' companion ref whose source
 *  record sc1 did not project). Read from the committed ledger so the shape under
 *  test is a producer's, not a test author's. */
function realLedgerSequenceDefinition(): unknown {
	const ledger = join(process.cwd(), ARTIFACTS_DIR, 'LLD-bfe98ff7f97178cf-s2.json');
	const raw = readFileSync(ledger, 'utf8');       // throws loudly if the ledger entry is gone
	const body = (JSON.parse(raw) as { body?: Record<string, unknown> }).body ?? {};
	const sq = body['sequenceDefinition'];
	assert.ok(sq !== undefined && typeof sq === 'object',
		'the committed S002 LLD must still carry a sequenceDefinition — it is the real record this projection was added for');
	return sq;
}

test('t1: structuredRecords projects sequenceDefinition VERBATIM from the REAL S002 ledger body', async () => {
	const SQ = realLedgerSequenceDefinition();
	const { repo, mdRel } = makeFixture({ json: { meta: {}, body: { sequenceDefinition: SQ } } });
	try {
		const v = asView((await handleArtifactContent({ repo, mdPath: mdRel }, undefined)));
		// Deep-equal to what the body stored, not merely present and not reshaped:
		// the projection is a pass-through, and a producer's real record is the
		// only input that can prove it did not quietly normalize anything.
		assert.deepEqual(v.sequenceDefinition as unknown, SQ);
		// And it really is the non-trivial shape — a record with participants and
		// ordered messages, so a round-trip of `{}` could not have passed this.
		const sq = v.sequenceDefinition as unknown as { participants?: unknown[]; messages?: unknown[] };
		assert.ok(Array.isArray(sq.participants) && sq.participants.length > 0, 'real record carries participants');
		assert.ok(Array.isArray(sq.messages) && sq.messages.length > 0, 'real record carries ordered messages');
	} finally {
		cleanup(repo);
	}
});

test('t1: a body WITHOUT sequenceDefinition yields no such key — never null, never {}', async () => {
	// The dominant case: only 3 artifact bodies in the whole ledger carry one.
	const { repo, mdRel } = makeFixture({ json: { meta: {}, body: { openQuestions: ['First?'] } } });
	try {
		const v = asView((await handleArtifactContent({ repo, mdPath: mdRel }, undefined)));
		// `'k' in v === false` is the assertion that matters: a key present with an
		// undefined value would type-check yet defeat `=== undefined` as the single
		// absence test under exactOptionalPropertyTypes.
		assert.equal('sequenceDefinition' in v, false, 'sequenceDefinition must be an ABSENT KEY');
		assert.equal(v.sequenceDefinition, undefined);
	} finally {
		cleanup(repo);
	}
});

test('t1: adding sequenceDefinition left every pre-existing projected record unchanged', async () => {
	// k7 (unchanged existing consumers) + the insrc-ide fork, which MIRRORS this
	// IPC payload shape: the addition is safe across repos only because nothing
	// existing moved. Asserted by projecting a body carrying all five and checking
	// the original four still come back exactly as the S001 suite expects.
	const SQ = realLedgerSequenceDefinition();
	const { repo, mdRel } = makeFixture({
		json: { meta: {}, body: { functionalDefinition: FD, erDefinition: ER, sequenceDefinition: SQ, uxDefinition: UX, companions: CO } },
	});
	try {
		const v = asView((await handleArtifactContent({ repo, mdPath: mdRel }, undefined)));
		assert.deepEqual(v.functionalDefinition, FD);
		assert.deepEqual(v.erDefinition, ER);
		assert.deepEqual(v.uxDefinition, UX);
		assert.deepEqual(v.companions, CO);
		assert.deepEqual(v.sequenceDefinition as unknown, SQ);
		// The six pre-sc1 members are also untouched by the addition.
		assert.equal(typeof v.artifactId, 'string');
		assert.equal(typeof v.kind, 'string');
		assert.equal(typeof v.renderedMarkdown, 'string');
		assert.ok(Array.isArray(v.openQuestions));
		assert.equal(typeof v.approvable, 'boolean');
	} finally {
		cleanup(repo);
	}
});

test('t1: a malformed sequenceDefinition travels through as written — the read path validates nothing', async () => {
	// validateErDefinition and its peers run at ASSEMBLY, inside the generating
	// workflow; the read path is a pass-through. S003's client renderer therefore
	// has to shape-check before it draws, which is why this is pinned here.
	const junk = { participants: 'not-an-array', messages: 42 };
	const { repo, mdRel } = makeFixture({ json: { meta: {}, body: { sequenceDefinition: junk } } });
	try {
		const v = asView((await handleArtifactContent({ repo, mdPath: mdRel }, undefined)));
		assert.deepEqual(v.sequenceDefinition as unknown, junk, 'no validation, no defaulting, no coercion');
	} finally {
		cleanup(repo);
	}
});

// ---------------------------------------------------------------------------
// Story 8d4b90c9/S001 t3 — the fields the review pane saves and shows comments with
// ---------------------------------------------------------------------------

test('review view: docPath, contentVersion, feedback, reviewer and state are returned, the existing fields are unchanged, and a changed markdown gives a different contentVersion', async () => {
	const REVIEWER = { gitUserName: () => 'Rev Iewer\n', osUserName: () => 'rev' };
	// the comments are Feedback lines stored beside the head; the body holds none
	const entries = [
		{ id: 'f1', text: 'First.', actor: { id: 'github:rev', kind: 'person', properties: {} }, timestamp: '2026-10-13T09:00:00.000Z', feedback: [], kind: 'revision-request', revision: 1, batchId: 'b1', anchor: { quote: 'rendered' } },
		{ id: 'f2', text: 'Second.', actor: { id: 'github:rev', kind: 'person', properties: {} }, timestamp: '2026-10-13T09:00:01.000Z', feedback: [], kind: 'revision-request', revision: 1, batchId: 'b1' },
	];
	const { repo, mdRel } = makeFixture({ json: { meta: {}, body: { openQuestions: ['First?'] } } });
	for (const entry of entries) new FileSidecarStore(repo).appendRecordSync('feedback', { artifactId: ID, entry });
	try {
		const v = asView((await handleArtifactContent({ repo, mdPath: mdRel }, undefined, REVIEWER)));
		assert.equal(v.docPath, MD_REL);
		assert.equal(v.contentVersion, createHash('sha256').update(MD_BODY, 'utf8').digest('hex').slice(0, 16));
		assert.match(v.contentVersion, /^[0-9a-f]{16}$/);
		assert.deepEqual(v.feedback, entries, 'the FeedbackService\'s lines, in order');
		assert.deepEqual(v.reviewer, { name: 'Rev Iewer', source: 'git' });
		assert.equal(v.state, 'pending');
		// The existing fields are what they were.
		assert.equal(v.artifactId, ID);
		assert.equal(v.kind, 'LLD');
		assert.equal(v.renderedMarkdown, MD_BODY);
		assert.deepEqual(v.openQuestions, [{ id: v.openQuestions[0]!.id, text: 'First?', status: 'open' }]);
		assert.equal(v.approvable, true);
		assert.equal('blockReason' in v, false);

		// An absolute mdPath gives the same repo-relative docPath.
		assert.equal(asView((await handleArtifactContent({ repo, mdPath: join(repo, mdRel) }, undefined, REVIEWER))).docPath, MD_REL);
		// The reviewer falls back to the OS login, with its source.
		assert.deepEqual(
			asView((await handleArtifactContent({ repo, mdPath: mdRel }, undefined, { ...REVIEWER, gitUserName: () => undefined }))).reviewer,
			{ name: 'rev', source: 'os' },
		);

		// A changed markdown gives a different contentVersion; the same text gives the same one.
		assert.equal(asView((await handleArtifactContent({ repo, mdPath: mdRel }, undefined, REVIEWER))).contentVersion, v.contentVersion);
		writeFileSync(join(repo, mdRel), MD_BODY + 'One more line.\n');
		const changed = asView((await handleArtifactContent({ repo, mdPath: mdRel }, undefined, REVIEWER)));
		assert.notEqual(changed.contentVersion, v.contentVersion);
		assert.equal(changed.contentVersion, createHash('sha256').update(MD_BODY + 'One more line.\n', 'utf8').digest('hex').slice(0, 16));
	} finally {
		cleanup(repo);
	}

	// state follows the lifecycle: approved or beyond, rejected, else pending; no feedback is an absent key.
	const states: readonly [Record<string, unknown>, string][] = [
		[{}, 'pending'],
		[approvedMeta(), 'approved'],
		[rejectedMeta(), 'rejected'],
		[draftMeta(), 'pending'],
		[lifecycleMeta({ status: 'completed', approval: true }), 'approved'],
		[{ approvedAt: '2026-10-13T10:00:00.000Z' }, 'pending'],   // the old stamp says nothing
	];
	for (const [meta, state] of states) {
		const fx = makeFixture({ json: { meta, body: {} } });
		try {
			const v = asView((await handleArtifactContent({ repo: fx.repo, mdPath: fx.mdRel }, undefined, REVIEWER)));
			assert.equal(v.state, state, JSON.stringify(meta));
			assert.equal('feedback' in v, false, 'no stored feedback is an absent key');
		} finally {
			cleanup(fx.repo);
		}
	}
	// An empty or non-list feedback is absent too.
	for (const feedback of [[], 'x', null]) {
		const fx = makeFixture({ json: { meta: {}, body: { feedback } } });
		try {
			assert.equal('feedback' in asView((await handleArtifactContent({ repo: fx.repo, mdPath: fx.mdRel }, undefined, REVIEWER))), false);
		} finally {
			cleanup(fx.repo);
		}
	}
});

// Story E20261013dd277f9c:S001 — a BUILD record is a listed kind: the pane reads it by the
// path the pending list gives.
test("handleArtifactContent serves a BUILD record's markdown by the path the pending list gives, with kind BUILD", async () => {
	const { listPendingArtifacts } = await import('../pending.js');
	const repo = mkdtempSync(join(tmpdir(), 'insrc-artcontent-build-'));
	try {
		const hash = '238917216d8fd532';
		const id = `BUILD-${hash}-s1`;
		const meta = { workflow: 'build', epicHash: hash, epicCreatedAt: '2026-09-19T08:00:00.000Z', epicSlug: 'demo', storyId: 's1', standalone: true };
		const dir = join(repo, ARTIFACTS_DIR);
		mkdirSync(dir, { recursive: true });
		writeFileSync(join(dir, `${id}.json`), JSON.stringify({ meta, body: { summary: 'built' } }));
		writeFileSync(join(dir, `CR-${hash}-s1.json`), JSON.stringify({ meta: { ...meta, workflow: 'code-review' }, body: { verdict: 'pass' } }));
		const mdRel = `docs/standalone/demo-E20260919${hash.slice(0, 8)}/S001/BUILD.md`;
		const text = `<!-- insrc:artifact ${id} -->\n\n# Build (standalone small) — Story S001\n\nAll tasks passed.\n`;
		mkdirSync(join(repo, mdRel, '..'), { recursive: true });
		writeFileSync(join(repo, mdRel), text);

		// The pending list gives the build record with this file's path,
		const listed = listPendingArtifacts(repo).find(a => a.artifactId === id);
		assert.ok(listed, 'the build record is pending');
		assert.equal(listed.mdPath, join(repo, mdRel));
		// and the content call serves it by that path.
		const view = asView((await handleArtifactContent({ repo, mdPath: listed.mdPath }, undefined)));
		assert.equal(view.artifactId, id);
		assert.equal(view.kind, 'BUILD');
		assert.equal(view.renderedMarkdown, text, 'its markdown, byte for byte');
		assert.equal(view.docPath, mdRel);
		assert.equal(view.state, 'pending');
		assert.equal(view.approvable, true, 'no design review blocks a build record; its code-review rule is enforced at approval');
		assert.deepEqual(view.openQuestions, []);
	} finally { cleanup(repo); }
});

// ---------------------------------------------------------------------------
// Story e1bfe4a4e63b6e95 s2 t2 — a withheld approval reported by the content call (sc3)
// ---------------------------------------------------------------------------

const IMPACT_HASH = 'c1d2e3f4a5b6c7d8';
const IMPACT_AT = '2026-01-01T00:00:00.000Z';
const IMPACT_GOOD = 'Epic impact: s1 changed the store this Story reads and s2 added the writer it reuses; both keep working and the root keys are unchanged.';

/** A Story's BUILD (pending unless `buildMeta` says otherwise) with its .md, and an approved LLD whose Epic impact analysis applies (or none). */
function impactRepo(opts: { story?: string; summary: string; lldImpact?: boolean; buildMeta?: Record<string, unknown> }): { repo: string; mdRel: string; buildId: string } {
	const story = opts.story ?? 's3';
	const repo = mkdtempSync(join(tmpdir(), 'insrc-artcontent-impact-'));
	if (opts.lldImpact !== false) {
		writeHead(repo, lldArtifactId(IMPACT_HASH, story), {
			meta: { workflow: 'design.story', storyId: story, epicHash: IMPACT_HASH, createdAt: IMPACT_AT, ...approvedMeta() },
			body: { epicImpact: { applies: true, storiesCovered: ['s1', 's2'], findings: 'x', sources: ['y'] } },
		});
	}
	const buildId = buildArtifactId(IMPACT_HASH, story);
	writeHead(repo, buildId, {
		meta: { workflow: 'build', storyId: story, epicHash: IMPACT_HASH, createdAt: IMPACT_AT, ...(opts.buildMeta ?? draftMeta()) },
		body: { summary: opts.summary, tasks: [], changeLog: [] },
	});
	const mdRel = `docs/epics/demo-E20260101${IMPACT_HASH.slice(0, 8)}/S00${story.slice(1)}/BUILD.md`;
	mkdirSync(join(repo, mdRel, '..'), { recursive: true });
	writeFileSync(join(repo, mdRel), `<!-- insrc:artifact ${buildId} -->\n\n# Build\n`);
	return { repo, mdRel, buildId };
}

test('artifact-content: a pending later-Story BUILD without Epic impact reads approvable false, overridable true, blockReason set', async () => {
	const fx = impactRepo({ summary: 'Built the writer.' });
	try {
		const v = asView(await handleArtifactContent({ repo: fx.repo, mdPath: fx.mdRel }, undefined));
		assert.equal(v.kind, 'BUILD');
		assert.equal(v.approvable, false);
		assert.equal(v.overridable, true);
		assert.match(String(v.blockReason), /no "Epic impact:" paragraph/);
		const gate = checkBuildEpicImpact(fx.repo, artifactJsonPath(fx.repo, fx.buildId));
		assert.ok(gate.applies && !gate.ok);
		assert.equal(v.blockReason, gate.reason, 'the same predicate and reason the approval gate refuses with');
	} finally { cleanup(fx.repo); }
});

test('artifact-content: first-Story BUILD, BUILD with Epic impact and non-BUILD documents read approvable true', async () => {
	const cases = [
		['a BUILD whose LLD has no Epic impact analysis (a first Story)', impactRepo({ story: 's1', summary: 'Built it.', lldImpact: false })],
		['a BUILD with its Epic impact paragraph', impactRepo({ summary: `${IMPACT_GOOD}\n\nBuilt the writer.` })],
		['an approved BUILD without the paragraph', impactRepo({ summary: 'Built it.', buildMeta: approvedMeta() })],
	] as const;
	for (const [label, fx] of cases) {
		try {
			const v = asView(await handleArtifactContent({ repo: fx.repo, mdPath: fx.mdRel }, undefined));
			assert.equal(v.approvable, true, label);
			assert.equal(v.blockReason, undefined, label);
			assert.equal(v.overridable, undefined, label);
		} finally { cleanup(fx.repo); }
	}
	const lld = makeFixture();
	try {
		const v = asView(await handleArtifactContent({ repo: lld.repo, mdPath: lld.mdRel }, undefined));
		assert.equal(v.approvable, true, 'a non-BUILD document');
		assert.equal(v.blockReason, undefined);
		assert.equal(v.overridable, undefined);
	} finally { cleanup(lld.repo); }
});

test('artifact-content: a BUILD whose Epic impact paragraph the approval gate refuses (too short) reads withheld with the gate\'s reason, so the pane never offers a plain approve the gate would withhold', async () => {
	const fx = impactRepo({ summary: 'Epic impact: s1 s2\n\nBuilt the writer.' });
	try {
		const gate = checkBuildEpicImpact(fx.repo, artifactJsonPath(fx.repo, fx.buildId));
		assert.ok(gate.applies && !gate.ok, 'the gate refuses a paragraph under the minimum');
		const v = asView(await handleArtifactContent({ repo: fx.repo, mdPath: fx.mdRel }, undefined));
		assert.equal(v.approvable, false);
		assert.equal(v.overridable, true);
		assert.equal(v.blockReason, gate.reason);
	} finally { cleanup(fx.repo); }
});

test('handleArtifactContent (Story e1bfe4a4 s3): a flagged record carries drift; an unflagged one carries none', async () => {
	const stale = { upstream: { entityId: 'AMD-0123456789abcdef-2', type: 'AMD', relation: 'amended-by' } as never, upstreamRevision: 1 };
	const flagged = makeFixture({ json: { meta: lifecycleMeta({ status: 'approved', approval: true, stale }), body: {} } });
	try {
		const v = asView(await handleArtifactContent({ repo: flagged.repo, mdPath: flagged.mdRel }, undefined));
		assert.deepEqual(v.drift?.causedBy, { artifactId: 'AMD-0123456789abcdef-2', kind: 'amendment', revision: 1 });
		assert.equal(typeof v.drift?.since, 'string');
	} finally { cleanup(flagged.repo); }
	const clean = makeFixture({ json: { meta: approvedMeta(), body: {} } });
	try {
		const v = asView(await handleArtifactContent({ repo: clean.repo, mdPath: clean.mdRel }, undefined));
		assert.equal('drift' in v, false, 'no drift field without a flag');
	} finally { cleanup(clean.repo); }
});

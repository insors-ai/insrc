/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Definition notes (Story e1bfe4a4 s6): a `definition.supersede` amendment rewords or retires
 * one Define constraint or criterion and is never applied to the HLD.
 *
 * Run:
 *   npx tsx --test src/workflow/amendments/__tests__/definition-notes.test.ts
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import type { Amendment, AmendmentRecord } from '../types.js';
import { isAmendmentRecord } from '../types.js';

const HASH = 'a3f4b8c9d1e2f3a4';

const NOTE: Amendment = {
	type:   'definition.supersede',
	target: { kind: 'criterion', storyId: 's1', criterionId: 'ac2' },
	effect: { kind: 'replaced', text: 'The pane shows the reason.' },
	reason: 'The criterion named a removed command.',
};

const HLD_KIND: Amendment = {
	type: 'sharedContract.fieldAdd',
	contractId: 'sc1',
	field: { name: 'sortBy', type: 'string', optional: true, purpose: 'sort order' },
	breaking: false,
};

function rec(amendment: Amendment, base: { hldBaseRunId: string; definitionBaseHash?: string }): Record<string, unknown> {
	return {
		id: `AMD-${HASH}-1`, epicHash: HASH, epicSlug: 'test-epic',
		...base,
		amendment, rationale: 'r', citations: [],
		proposedBy: { workflow: 'build', runId: 'run-1', stepId: 'note' },
		proposedAt: '2026-12-29T00:00:00.000Z', status: 'pending',
	};
}

test('record validator accepts a note and an HLD kind, each with its own base', () => {
	assert.equal(isAmendmentRecord(rec(NOTE, { hldBaseRunId: '', definitionBaseHash: 'd'.repeat(64) })), true);
	const retired: Amendment = { type: 'definition.supersede', target: { kind: 'constraint', constraintId: 'k2' }, effect: { kind: 'retired' }, reason: 'gone', decidingRecord: 'LLD-x-s1' };
	assert.equal(isAmendmentRecord(rec(retired, { hldBaseRunId: '', definitionBaseHash: 'abc' })), true);
	const local: Amendment = { type: 'definition.supersede', target: { kind: 'constraint', constraintId: 'k1', storyId: 's2' }, effect: { kind: 'retired' }, reason: 'gone' };
	assert.equal(isAmendmentRecord(rec(local, { hldBaseRunId: '', definitionBaseHash: 'abc' })), true);
	assert.equal(isAmendmentRecord(rec(HLD_KIND, { hldBaseRunId: 'base-1' })), true);
});

test('record validator refuses mixed or missing bases', () => {
	assert.equal(isAmendmentRecord(rec(NOTE, { hldBaseRunId: 'base-1', definitionBaseHash: 'abc' })), false, 'note with an HLD base');
	assert.equal(isAmendmentRecord(rec(NOTE, { hldBaseRunId: '' })), false, 'note with no Define base');
	assert.equal(isAmendmentRecord(rec(NOTE, { hldBaseRunId: '', definitionBaseHash: '  ' })), false, 'note with a blank Define base');
	assert.equal(isAmendmentRecord(rec(HLD_KIND, { hldBaseRunId: 'base-1', definitionBaseHash: 'abc' })), false, 'HLD kind with a Define base');
	assert.equal(isAmendmentRecord(rec(HLD_KIND, { hldBaseRunId: '' })), false, 'HLD kind with no HLD base');
});

test('record validator refuses a note with a malformed target or effect', () => {
	const base = { hldBaseRunId: '', definitionBaseHash: 'abc' };
	const bad: Record<string, unknown>[] = [
		{ ...NOTE, target: { kind: 'story', storyId: 's1' } },
		{ ...NOTE, target: { kind: 'criterion', storyId: 's1' } },
		{ ...NOTE, target: { kind: 'criterion', storyId: '', criterionId: 'ac1' } },
		{ ...NOTE, target: { kind: 'constraint', constraintId: ' ' } },
		{ ...NOTE, target: { kind: 'constraint', constraintId: 'k1', storyId: '' } },
		{ ...NOTE, target: null },
		{ ...NOTE, effect: { kind: 'replaced', text: '' } },
		{ ...NOTE, effect: { kind: 'removed' } },
		{ ...NOTE, effect: undefined },
		{ ...NOTE, reason: '   ' },
		{ ...NOTE, decidingRecord: '' },
	];
	for (const a of bad) assert.equal(isAmendmentRecord(rec(a as unknown as Amendment, base)), false, JSON.stringify(a));
});

// Type-level check: a note is an Amendment and a record may carry its Define base.
const _typed: AmendmentRecord = rec(NOTE, { hldBaseRunId: '', definitionBaseHash: 'abc' }) as unknown as AmendmentRecord;
void _typed;

// ---------------------------------------------------------------------------
// t2: notes stay out of every HLD path
// ---------------------------------------------------------------------------

import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { dirname } from 'node:path';
import { artifactJsonPath, hldArtifactId, lldArtifactId } from '../../storage.js';
import type { HldArtifact, HldBody } from '../../artifacts/hld.js';
import type { LldArtifact } from '../../artifacts/lld.js';
import { applyAmendments, AmendmentApplyError } from '../applier.js';
import { driftTargetStories } from '../drift-targets.js';
import { getEffectiveHash, getEffectiveHld } from '../effective.js';
import { scanLldStaleness } from '../staleness.js';
import { approveAmendment, approvedInApplyOrder, listApprovedAmendments, proposeAmendment, readAmendment } from '../store.js';
import { mkAmendmentRepo } from './epic-head.js';

function hldBody(): HldBody {
	return {
		frameworkSummary: 'x', architectureShape: 'x',
		sharedContracts: [{ id: 'sc1', name: 'API', purpose: 'p', interfaceSketch: 'interface API { fn(): void; }', ownedByStory: 's1', consumedByStories: ['s2'], assumptions: [] }],
		storyBoundaries: [
			{ storyId: 's1', owns: ['sc1'], depends: [], internal: 'x' },
			{ storyId: 's2', owns: [], depends: ['sc1'], internal: 'x' },
		],
		nonFunctional: { performance: 'x' },
		rolloutOverview: { phases: [{ name: 'A', includesStories: ['s1', 's2'], rationale: 'x', backwardCompat: '', featureFlag: null }], orderingRationale: 'x', riskyBits: [] },
		alternativesConsidered: [
			{ id: 'a1', name: 'A1', oneLineSummary: 'x', approach: 'x', pros: ['x'], cons: ['x'], costEstimate: 'S' },
			{ id: 'a2', name: 'A2', oneLineSummary: 'x', approach: 'x', pros: ['x'], cons: ['x'], costEstimate: 'S' },
		],
		chosenAlternative: 'a1', openQuestions: [],
	};
}

function seedHld(repo: string): HldArtifact {
	const json = artifactJsonPath(repo, hldArtifactId(HASH));
	mkdirSync(dirname(json), { recursive: true });
	const a: HldArtifact = {
		meta: { workflow: 'design.epic', runId: 'hld-1', repoPath: repo, createdAt: new Date().toISOString(), model: 'client', elapsedMs: 0, repoIndexedAt: null, schemaVersion: 1, epicHash: HASH, epicSlug: 'test-epic', approvedAt: new Date().toISOString() },
		body: hldBody(), citations: [{ id: 'c1', kind: 'analyze-bundle', ref: 'x' }],
	};
	writeFileSync(json, JSON.stringify(a, null, 2));
	return a;
}

function seedLld(repo: string, storyId: string, hash: string): void {
	const json = artifactJsonPath(repo, lldArtifactId(HASH, storyId));
	mkdirSync(dirname(json), { recursive: true });
	const a: LldArtifact = {
		meta: { workflow: 'design.story', runId: `lld-${storyId}`, repoPath: repo, createdAt: new Date().toISOString(), model: 'client', elapsedMs: 0, repoIndexedAt: null, schemaVersion: 1, epicHash: HASH, epicSlug: 'test-epic', storyId, hldBaseRunId: 'hld-1', hldEffectiveHash: hash, hldAmendmentsApplied: [] },
		body: {
			hldContextSlice: {} as never, contractDetails: { surfaceLevel: 'internal', api: [] }, dataModelChanges: [], interactionWithShared: [],
			errorPaths: { errorCases: [], edgeCases: [], invariantsToPreserve: [] }, testStrategy: { testLevels: [], acceptanceMapping: [], testFramework: 'x' },
			alternativesConsidered: [], chosenAlternative: 'a1', openQuestions: [],
		},
		citations: [],
	};
	writeFileSync(json, JSON.stringify(a, null, 2));
}

function noteRecord(id: string): AmendmentRecord {
	return {
		id, epicHash: HASH, epicSlug: 'test-epic', hldBaseRunId: '', definitionBaseHash: 'd'.repeat(64),
		amendment: NOTE, rationale: 'reword', citations: [],
		proposedBy: { workflow: 'build', runId: 'run-1', storyId: 's2', stepId: 'note' },
		proposedAt: new Date().toISOString(), status: 'pending',
	};
}

test('an approved note leaves the effective HLD, its hash and LLD staleness unchanged and is never applied', async () => {
	const repo = mkAmendmentRepo(HASH);
	try {
		const base = seedHld(repo);
		const before = getEffectiveHash(repo, HASH, base);
		seedLld(repo, 's1', before);
		seedLld(repo, 's2', before);
		const staleBefore = scanLldStaleness(repo, HASH, base);

		const id = `AMD-${HASH}-1`;
		await proposeAmendment(repo, noteRecord(id));
		const read = readAmendment(repo, id);
		assert.equal(read.definitionBaseHash, 'd'.repeat(64), 'the Define base round-trips through the head');
		assert.equal(read.hldBaseRunId, '');
		await approveAmendment(repo, id, 'tester');
		assert.equal(readAmendment(repo, id).status, 'approved');

		assert.deepEqual(listApprovedAmendments(repo, HASH), [], 'approvedInApplyOrder never returns a note');
		assert.equal(getEffectiveHash(repo, HASH, base), before);
		assert.deepEqual(getEffectiveHld(repo, HASH, base).body, base.body);
		assert.deepEqual(scanLldStaleness(repo, HASH, base), staleBefore);
	} finally { rmSync(repo, { recursive: true, force: true }); }
});

test('approvedInApplyOrder excludes a note; the applier refuses one; driftTargetStories returns []', () => {
	const approved = { ...noteRecord(`AMD-${HASH}-2`), status: 'approved' as const, approvedAt: '2026-12-29T00:00:00.000Z' };
	assert.deepEqual(approvedInApplyOrder([approved]), []);
	assert.throws(() => applyAmendments(hldBody(), [approved]), (e: unknown) => e instanceof AmendmentApplyError && /definition note/.test(e.message));
	assert.deepEqual(driftTargetStories(approved, hldBody()), []);
});

// ---------------------------------------------------------------------------
// t3: proposeDefinitionAmendment
// ---------------------------------------------------------------------------

import { readdirSync, readFileSync } from 'node:fs';
import { contentHash } from '../../artifact-core/lifecycle.js';
import { join } from 'node:path';
import { DEF_CREATED, seedDefineRepo as seedDefine } from './define-fixture.js';
import { defineArtifactPaths } from '../../storage.js';
import { proposeDefinitionAmendment } from '../definition-notes.js';

const seedDefineRepo = (approved: boolean): string => seedDefine(HASH, approved);
import type { DefinitionNoteInput } from '../definition-notes.js';


const amdFiles = (repo: string): string[] => readdirSync(join(repo, '.insrc', 'artifacts')).filter(n => n.startsWith('AMD-'));

function input(over: Partial<DefinitionNoteInput> = {}): DefinitionNoteInput {
	return {
		epicHash: HASH,
		target: { kind: 'criterion', storyId: 's1', criterionId: 'ac2' },
		effect: { kind: 'replaced', text: 'The pane shows the reason.' },
		reason: 'The criterion named a removed command.',
		proposedBy: { workflow: 'build', runId: 'run-1', storyId: 's1', stepId: 'note' },
		...over,
	};
}

test('proposeDefinitionAmendment writes one pending AMD on the approved Define', async () => {
	const repo = seedDefineRepo(true);
	try {
		const r = await proposeDefinitionAmendment(repo, input({ decidingRecord: `LLD-${HASH}-s1` }));
		assert.ok('amendmentId' in r, JSON.stringify(r));
		assert.equal(r.amendmentId, `AMD-${HASH}-1`);
		assert.equal(amdFiles(repo).filter(n => n.endsWith('.json') && !n.endsWith('.log.jsonl')).length, 1);
		const rec2 = readAmendment(repo, r.amendmentId);
		assert.equal(rec2.status, 'pending');
		assert.equal(rec2.amendment.type, 'definition.supersede');
		assert.equal(rec2.hldBaseRunId, '');
		const def = JSON.parse(readFileSync(defineArtifactPaths(repo, HASH, DEF_CREATED, 'epic', 'test-epic').json, 'utf8')) as { body: unknown; citations: unknown };
		assert.equal(rec2.definitionBaseHash, contentHash('', { body: def.body, citations: def.citations }), 'the base is the approved Define\'s content hash');
		assert.deepEqual(rec2.amendment, { type: 'definition.supersede', target: { kind: 'criterion', storyId: 's1', criterionId: 'ac2' }, effect: { kind: 'replaced', text: 'The pane shows the reason.' }, reason: 'The criterion named a removed command.', decidingRecord: `LLD-${HASH}-s1`, originalText: 'Given g2, when w2, then t2.' }, 'the note records the item\'s wording at proposal');
	} finally { rmSync(repo, { recursive: true, force: true }); }
});

test('proposeDefinitionAmendment names a missing target and writes nothing', async () => {
	const repo = seedDefineRepo(true);
	try {
		const cases: [DefinitionNoteInput['target'], RegExp][] = [
			[{ kind: 'constraint', constraintId: 'k7' }, /constraint 'k7' is not among the Define's constraints/],
			[{ kind: 'constraint', constraintId: 'k1', storyId: 's1' }, /constraint 'k1' is not among Story s1's local constraints/],
			[{ kind: 'constraint', constraintId: 'k9', storyId: 's5' }, /Story 's5' is not in the Define/],
			[{ kind: 'criterion', storyId: 's5', criterionId: 'ac1' }, /Story 's5' is not in the Define/],
			[{ kind: 'criterion', storyId: 's2', criterionId: 'ac2' }, /criterion 'ac2' is not among Story s2's acceptance criteria/],
		];
		for (const [target, msg] of cases) {
			const r = await proposeDefinitionAmendment(repo, input({ target }));
			assert.ok('error' in r && r.error === 'definition-target-absent', JSON.stringify(r));
			assert.match(r.detail, msg);
		}
		assert.deepEqual(amdFiles(repo), []);
		// the found ones succeed: a global constraint, a Story-local constraint, retired
		for (const target of [{ kind: 'constraint', constraintId: 'k1' }, { kind: 'constraint', constraintId: 'k9', storyId: 's1' }] as const) {
			const ok = await proposeDefinitionAmendment(repo, input({ target, effect: { kind: 'retired' } }));
			assert.ok('amendmentId' in ok, JSON.stringify(ok));
		}
	} finally { rmSync(repo, { recursive: true, force: true }); }
});

test('two overlapping proposals get distinct ids and both notes are kept', async () => {
	const repo = seedDefineRepo(true);
	try {
		const [a, b] = await Promise.all([
			proposeDefinitionAmendment(repo, input()),
			proposeDefinitionAmendment(repo, input({ target: { kind: 'constraint', constraintId: 'k1' }, effect: { kind: 'retired' } })),
		]);
		assert.ok('amendmentId' in a && 'amendmentId' in b, JSON.stringify([a, b]));
		assert.notEqual(a.amendmentId, b.amendmentId);
		assert.equal(readAmendment(repo, a.amendmentId).amendment.type, 'definition.supersede');
		const bt = readAmendment(repo, b.amendmentId).amendment;
		assert.ok(bt.type === 'definition.supersede' && bt.target.kind === 'constraint');
	} finally { rmSync(repo, { recursive: true, force: true }); }
});

test('proposeDefinitionAmendment refuses an unapproved Define and an invalid note, writing nothing', async () => {
	const draft = seedDefineRepo(false);
	const repo = seedDefineRepo(true);
	try {
		const r = await proposeDefinitionAmendment(draft, input());
		assert.ok('error' in r && r.error === 'definition-not-approved', JSON.stringify(r));
		assert.match(r.detail, /is pending; a note can only qualify an approved Define/);
		assert.deepEqual(amdFiles(draft), []);
		const missing = await proposeDefinitionAmendment(repo, input({ epicHash: 'ffffffffffffffff' }));
		assert.ok('error' in missing && missing.error === 'definition-not-approved', JSON.stringify(missing));
		assert.match(missing.detail, /has no Define/);
		const malformed = await proposeDefinitionAmendment(repo, input({ epicHash: 'not/a hash' }));
		assert.ok('error' in malformed && malformed.error === 'invalid-definition-note', JSON.stringify(malformed));
		assert.match(malformed.detail, /is not an Epic hash/);

		const bad: [Partial<DefinitionNoteInput>, RegExp][] = [
			[{ reason: '  ' }, /reason is blank/],
			[{ effect: { kind: 'replaced', text: '' } }, /replacement wording/],
			[{ decidingRecord: 'not an id' }, /not an artifact id/],
			[{ target: { kind: 'criterion', storyId: 's1', criterionId: '' } }, /criterionId is blank/],
		];
		for (const [over, msg] of bad) {
			const b = await proposeDefinitionAmendment(repo, input(over));
			assert.ok('error' in b && b.error === 'invalid-definition-note', JSON.stringify(b));
			assert.match(b.detail, msg);
		}
		assert.deepEqual(amdFiles(repo), []);
	} finally {
		rmSync(draft, { recursive: true, force: true });
		rmSync(repo, { recursive: true, force: true });
	}
});

test('proposeDefinitionAmendment refuses a Define changed after its approval or unreadable, writing nothing', async () => {
	const repo = seedDefineRepo(true);
	try {
		const path = defineArtifactPaths(repo, HASH, DEF_CREATED, 'epic', 'test-epic').json;
		writeFileSync(path + '.orig', readFileSync(path));
		const head = JSON.parse(readFileSync(path, 'utf8')) as { meta: { lifecycle: { revision: { contentHash: string } } }; body: { problem: string }; citations: unknown };
		head.body.problem = 'edited after approval';
		writeFileSync(path, JSON.stringify(head, null, 2));
		const r = await proposeDefinitionAmendment(repo, input());
		assert.ok('error' in r && r.error === 'definition-not-approved', JSON.stringify(r));
		assert.match(r.detail, /changed after its approval/);
		const nested = JSON.stringify({ meta: head.meta, body: { ...head.body, stories: [null] }, citations: head.citations });
		const lifecycleNoHash = JSON.parse(nested) as { meta: { lifecycle: { revision: { contentHash: string } } } };
		lifecycleNoHash.meta.lifecycle.revision.contentHash = '';
		for (const raw of ['null', '{"meta":null,"body":{}}', '{"meta":{},"body":{"stories":3}}']) {
			writeFileSync(path, raw);
			const u = await proposeDefinitionAmendment(repo, input());
			assert.ok('error' in u && u.error === 'definition-not-approved', raw + ' ' + JSON.stringify(u));
			assert.match(u.detail, /cannot be read|not a readable Define/);
		}
		// approved status with no recorded revision hash: nothing to note against
		writeFileSync(path, JSON.stringify(lifecycleNoHash));
		const noHash = await proposeDefinitionAmendment(repo, input());
		assert.ok('error' in noHash && noHash.error === 'definition-not-approved', JSON.stringify(noHash));
		assert.match(noHash.detail, /no approved revision hash/);
		// approved status with a malformed (null) approval record: the canonical decoder refuses it
		const nullApproval = JSON.parse(readFileSync(path + '.orig', 'utf8')) as { meta: { lifecycle: Record<string, unknown> } };
		nullApproval.meta.lifecycle['approval'] = null;
		writeFileSync(path, JSON.stringify(nullApproval));
		const na = await proposeDefinitionAmendment(repo, input());
		assert.ok('error' in na && na.error === 'definition-not-approved', JSON.stringify(na));
		assert.match(na.detail, /malformed approval/);
		// an approval of an earlier revision does not cover the current one
		const older = JSON.parse(readFileSync(path + '.orig', 'utf8')) as { meta: { lifecycle: { revision: { number: number }; approval: { revision: number } } } };
		older.meta.lifecycle.approval.revision = older.meta.lifecycle.revision.number;
		older.meta.lifecycle.revision.number += 1;
		writeFileSync(path, JSON.stringify(older));
		const ol = await proposeDefinitionAmendment(repo, input());
		assert.ok('error' in ol && ol.error === 'definition-not-approved', JSON.stringify(ol));
		assert.match(ol.detail, /its approval covers revision/);
		// a hashed Define whose stories hold a malformed entry
		const nestedHashed = JSON.parse(nested) as { meta: { lifecycle: { revision: { contentHash: string } } }; body: unknown; citations: unknown };
		nestedHashed.meta.lifecycle.revision.contentHash = contentHash('', { body: nestedHashed.body, citations: nestedHashed.citations });
		writeFileSync(path, JSON.stringify(nestedHashed));
		const n2 = await proposeDefinitionAmendment(repo, input());
		assert.ok('error' in n2 && n2.error === 'definition-not-approved', JSON.stringify(n2));
		assert.match(n2.detail, /cannot be read|not a readable Define/);
		assert.deepEqual(amdFiles(repo), []);
	} finally {
		rmSync(repo, { recursive: true, force: true });
	}
});

// --- t5: the effective definition -------------------------------------------------------------------------------

import { getEffectiveDefinition, notedBody, orphanedNotes } from '../effective-definition.js';
import type { DefinitionSupersede } from '../types.js';
import { currentDefinitionState, itemTextOf } from '../definition-notes.js';

async function approvedNote(repo: string, n: number, amendment: DefinitionSupersede): Promise<string> {
	const id = `AMD-${HASH}-${n}`;
	await proposeAmendment(repo, {
		id, epicHash: HASH, epicSlug: 'test-epic', hldBaseRunId: '', definitionBaseHash: currentDefinitionState(repo, HASH)?.hash ?? 'no-define',
		amendment: ((t) => t === undefined ? amendment : { ...amendment, originalText: t })(itemTextOf(currentDefinitionState(repo, HASH)!.body, amendment.target)), rationale: amendment.reason, citations: [],
		proposedBy: { workflow: 'definition-note', runId: 'r', stepId: 'propose' },
		proposedAt: '2026-12-29T00:00:00Z', status: 'pending',
	});
	await approveAmendment(repo, id, 'tester');
	return id;
}

test('getEffectiveDefinition: the latest approved note on an item is current, earlier ones are replacedBy it, a note on a removed item is orphaned, and no notes reads as before', async () => {
	const repo = seedDefineRepo(true);
	try {
		const def = JSON.parse(readFileSync(defineArtifactPaths(repo, HASH, DEF_CREATED, 'epic', 'test-epic').json, 'utf8')) as Parameters<typeof getEffectiveDefinition>[2];
		// no notes: the stored body object itself, no views
		const plain = getEffectiveDefinition(repo, HASH, def);
		assert.equal(plain, def, 'with no notes the stored Define itself, no added field');
		assert.equal(plain.definitionNotes, undefined);
		assert.equal(notedBody(plain), def.body, 'a Define with no notes reads exactly as before');
		assert.deepEqual(orphanedNotes(plain), []);

		const first  = await approvedNote(repo, 1, { type: 'definition.supersede', target: { kind: 'criterion', storyId: 's1', criterionId: 'ac2' }, effect: { kind: 'replaced', text: 'First rewording' }, reason: 'r1' });
		const second = await approvedNote(repo, 2, { type: 'definition.supersede', target: { kind: 'criterion', storyId: 's1', criterionId: 'ac2' }, effect: { kind: 'retired' }, reason: 'r2', decidingRecord: `DEF-${HASH}` });
		const glob   = await approvedNote(repo, 3, { type: 'definition.supersede', target: { kind: 'constraint', constraintId: 'k1' }, effect: { kind: 'replaced', text: 'New global rule' }, reason: 'r3' });
		const gone   = await approvedNote(repo, 4, { type: 'definition.supersede', target: { kind: 'criterion', storyId: 's1', criterionId: 'ac7' }, effect: { kind: 'retired' }, reason: 'r4' });

		const eff = getEffectiveDefinition(repo, HASH, def);
		assert.deepEqual(eff.body, def.body, 'the stored definition is unchanged');
		const byId = new Map(eff.definitionNotes.map(n => [n.amendmentId, n]));
		assert.equal(byId.get(first)!.replacedBy, second, 'the earlier note names the later one');
		assert.equal(byId.get(first)!.originalText, 'Given g2, when w2, then t2.');
		assert.equal(byId.get(second)!.replacedBy, undefined, 'the later note is current');
		assert.equal(byId.get(glob)!.originalText, 'Global rule');
		assert.equal(byId.get(gone)!.orphaned, true);
		assert.equal(byId.get(gone)!.originalText, '');
		assert.deepEqual(orphanedNotes(eff).map(n => n.amendmentId), [gone], 'a note on a removed item is listed apart');

		const body = notedBody(eff);
		const ac2 = body.stories[0]!.acceptanceCriteria[1] as unknown as { then: string; note: Record<string, unknown> };
		assert.equal(ac2.then, 't2', 'the original text stays');
		assert.deepEqual(ac2.note, { status: 'retired', reason: 'r2', amendmentId: second, decidingRecord: `DEF-${HASH}`, earlierNotes: [{ status: 'replaced', text: 'First rewording', reason: 'r1', amendmentId: first }] });
		const k1 = body.constraints[0] as unknown as { text: string; note: Record<string, unknown> };
		assert.equal(k1.text, 'Global rule');
		assert.deepEqual(k1.note, { status: 'replaced', text: 'New global rule', reason: 'r3', amendmentId: glob });
		assert.equal((body.stories[0]!.acceptanceCriteria[0] as { note?: unknown }).note, undefined, 'an item with no note is unchanged');
		assert.equal(JSON.stringify(body).includes('ac7'), false, 'an orphaned note is never attached to another item');
	} finally { rmSync(repo, { recursive: true, force: true }); }
});

// --- t7: approving a note ---------------------------------------------------------------------------------------

import { createRepoLifecycle } from '../../artifact-core/repo-lifecycle.js';
import { amendmentPath } from '../store.js';

test('approveAmendment approves a note without driftTargeted or flagging', async () => {
	const repo = seedDefineRepo(true);
	try {
		const out = await proposeDefinitionAmendment(repo, input({ effect: { kind: 'retired' } }));
		assert.ok('amendmentId' in out, JSON.stringify(out));
		const id = (out as { amendmentId: string }).amendmentId;
		const { service } = createRepoLifecycle(repo);
		const seen: string[] = [];
		const spy = new Proxy(service, { get(t, p, r) { const v = Reflect.get(t, p, r) as unknown; return p === 'apply' ? (async (...a: unknown[]) => { seen.push(`${String(a[0])}:${String(a[1])}`); return (v as (...x: unknown[]) => unknown).apply(t, a); }) : v; } });
		const record = await approveAmendment(repo, id, 'tester', { lifecycle: spy } as never);
		assert.equal(record.status, 'approved');
		assert.equal(record.driftTargeted, undefined, 'a note is not drift-targeted');
		const head = JSON.parse(readFileSync(amendmentPath(repo, id), 'utf8')) as { meta: { lifecycle: { approval: Record<string, unknown> } } };
		assert.equal(head.meta.lifecycle.approval['driftTargeted'], undefined);
		assert.deepEqual(seen, [`${id}:approve`], 'only the approval is applied: no record is flagged');
	} finally { rmSync(repo, { recursive: true, force: true }); }
});

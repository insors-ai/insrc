/**
 * Story e1bfe4a4e63b6e95/s6, task t5: the definition readers show each approved definition note beside its item's
 * original text: requireApprovedEpic, readPlanUpstream (plan, and build through the plan), the design.story and
 * design.epic contexts and the tracker context. A Define with no notes reads exactly as before.
 * Run: npm test -- src/workflow/__tests__/definition-notes-readers.test.ts
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { registerDesignStoryRunners } from '../runners/design-story/index.js';
import { registerDesignEpicRunners } from '../runners/design-epic/index.js';
import { registerPlanRunners } from '../runners/plan/index.js';
import { assemblePushContext } from '../runners/tracker/context.js';
import { pushPrompt } from '../runners/tracker/index.js';
import { getRunner } from '../executor.js';
import { readDefineArtifact, readPlanUpstream, requireApprovedEpic } from '../gates.js';
import { renderImplementPrompt } from '../../daemon/steps/build-step/render.js';
import type { ResolvedTask } from '../../daemon/steps/build-step/render.js';
import { approveAmendment, proposeAmendment } from '../amendments/store.js';
import type { DefinitionSupersede } from '../amendments/types.js';
import { currentDefinitionState, itemTextOf } from '../amendments/definition-notes.js';

/** The content hash of the Define as it stands: what a note proposed now records as its base. */
const baseOf = (repo: string, hash: string): string => currentDefinitionState(repo, hash)?.hash ?? 'no-define';
/** The note as a proposal writes it now: with the item's wording at proposal (none for an item not in the Define). */
const asProposed = (repo: string, hash: string, a: DefinitionSupersede): DefinitionSupersede => {
	const body = currentDefinitionState(repo, hash)?.body;
	const text = body === undefined ? undefined : itemTextOf(body, a.target);
	return text === undefined ? a : { ...a, originalText: text };
};
import { artifactJsonPath, defineArtifactId, hldArtifactId, lldArtifactId } from '../storage.js';
import { computeHldEffectiveHash } from '../artifacts/lld.js';
import { approvedMeta, writeHead } from './lifecycle-fixtures.js';
import { renderDefinePage } from '../record-pages.js';
import { getEffectiveDefinition } from '../amendments/effective-definition.js';
import { appendStoryToDefine } from '../gates.js';
import { linkDocsToIssues } from '../tracker/link.js';
import { questionId, recordResolution } from '../questions.js';
import { autoPushEpicOnHld } from '../tracker-auto.js';
import { defineArtifactPaths } from '../storage.js';
import { handleWorkflowRevise } from '../../daemon/workflow-revise.js';
import { createRepoLifecycle } from '../artifact-core/repo-lifecycle.js';
import { headHashOf } from '../artifact-core/journal.js';
import { HASH as KIT_HASH, CREATED as KIT_CREATED, SLUG as KIT_SLUG, fakeTracker, seed as seedKit, via } from './approve-fallback-kit.js';
import type { StepRunnerContext } from '../types.js';

registerDesignStoryRunners();
registerDesignEpicRunners();
registerPlanRunners();

const HASH = 'd4e5f6a7b8c9d0e1';
const AT = '2026-01-01T00:00:00.000Z';

function epicRepo(): string {
	const repo = mkdtempSync(join(tmpdir(), 'insrc-defnote-readers-'));
	const meta = { epicHash: HASH, epicSlug: 'notes', createdAt: AT, epicCreatedAt: AT, ...approvedMeta() };
	writeHead(repo, defineArtifactId(HASH), {
		meta: { workflow: 'define', ...meta },
		body: {
			flavor: 'enhancement', problem: 'Readers show approved wording changes. Second sentence.', nonGoals: [], assumptions: [], openQuestions: ['Which page layout?'],
			constraints: [{ id: 'k1', text: 'Global rule', type: 'convention', source: 'c1' }],
			stories: [{ id: 's1', title: 'One', userValue: 'uv', dependsOn: [],
				localConstraints: [{ id: 'k9', text: 'Local rule', type: 'invariant', source: 'c1' }],
				acceptanceCriteria: [{ id: 'ac1', given: 'g', when: 'w', then: 't', operationalizes: [] }, { id: 'ac2', given: 'g2', when: 'w2', then: 't2', operationalizes: [] }] }],
		},
		citations: [{ id: 'c1', kind: 'analyze-bundle', ref: 'x' }],
	});
	writeHead(repo, hldArtifactId(HASH), {
		meta: { workflow: 'design.epic', runId: 'r', ...meta },
		body: { frameworkSummary: 'f', sharedContracts: [], storyBoundaries: [{ storyId: 's1', owns: [], depends: [], internal: 'x' }], rolloutOverview: { phases: [] }, nonFunctional: {} },
		citations: [],
	});
	writeHead(repo, lldArtifactId(HASH, 's1'), {
		meta: { workflow: 'design.story', runId: 'r', storyId: 's1', hldBaseRunId: 'r', hldEffectiveHash: computeHldEffectiveHash('r', []), ...meta },
		body: { contractDetails: { api: [] }, testStrategy: { testLevels: [], acceptanceMapping: [] } },
		citations: [],
	});
	return repo;
}

async function approvedNote(repo: string, n: number, amendment: DefinitionSupersede): Promise<string> {
	const id = `AMD-${HASH}-${n}`;
	await proposeAmendment(repo, {
		id, epicHash: HASH, epicSlug: 'notes', hldBaseRunId: '', definitionBaseHash: baseOf(repo, HASH),
		amendment: asProposed(repo, HASH, amendment), rationale: amendment.reason, citations: [],
		proposedBy: { workflow: 'definition-note', runId: 'r', stepId: 'propose' },
		proposedAt: '2026-12-29T00:00:00Z', status: 'pending',
	});
	await approveAmendment(repo, id, 'tester');
	return id;
}

/** Two notes on s1/ac2 (the later retires it), one rewording k1, one on a criterion the Define no longer has, and one
 *  rewording s1's local constraint k9. */
async function addNotes(repo: string): Promise<{ first: string; second: string; glob: string; gone: string; local: string }> {
	const first  = await approvedNote(repo, 1, { type: 'definition.supersede', target: { kind: 'criterion', storyId: 's1', criterionId: 'ac2' }, effect: { kind: 'replaced', text: 'First rewording of ac2' }, reason: 'ac2 was ambiguous' });
	const second = await approvedNote(repo, 2, { type: 'definition.supersede', target: { kind: 'criterion', storyId: 's1', criterionId: 'ac2' }, effect: { kind: 'retired' }, reason: 'ac2 no longer applies' });
	const glob   = await approvedNote(repo, 3, { type: 'definition.supersede', target: { kind: 'constraint', constraintId: 'k1' }, effect: { kind: 'replaced', text: 'Reworded global rule' }, reason: 'k1 was too strict' });
	const gone   = await approvedNote(repo, 4, { type: 'definition.supersede', target: { kind: 'criterion', storyId: 's1', criterionId: 'ac9' }, effect: { kind: 'retired' }, reason: 'ac9 was dropped' });
	const local  = await approvedNote(repo, 5, { type: 'definition.supersede', target: { kind: 'constraint', constraintId: 'k9', storyId: 's1' }, effect: { kind: 'replaced', text: 'Reworded local rule' }, reason: 'k9 was unclear' });
	return { first, second, glob, gone, local };
}

const ctxOf = (repo: string, workflow: string, params: Record<string, unknown> = {}): StepRunnerContext =>
	({ intent: { workflow, repoPath: repo, focus: 'f', params: { epicHash: HASH, storyId: 's1', ...params } } } as unknown as StepRunnerContext);

async function promptOf(workflow: 'design.story' | 'design.epic' | 'plan', repo: string): Promise<string> {
	const r = await getRunner(workflow, 'context.assemble').run(ctxOf(repo, workflow));
	assert.equal(r.type, 'llm-pause');
	const p = r as unknown as { prompt: string; userTurn: string };
	return `${p.prompt}\n${p.userTurn}`;
}

async function pushExecutePrompt(repo: string): Promise<string> {
	const cfg = join(repo, 'repo-config.json');
	writeFileSync(cfg, JSON.stringify({ repos: { [repo]: { type: 'github', owner: 'acme', repo: 'demo' } } }));
	const prior = process.env['INSRC_REPO_CONFIG'];
	process.env['INSRC_REPO_CONFIG'] = cfg;
	try { return pushPrompt(await assemblePushContext(ctxOf(repo, 'tracker.push'))); }
	finally { if (prior === undefined) delete process.env['INSRC_REPO_CONFIG']; else process.env['INSRC_REPO_CONFIG'] = prior; }
}

async function trackerBodies(repo: string): Promise<{ epicBodyMd: string; storyBodyMd: string }> {
	const cfg = join(repo, 'repo-config.json');
	writeFileSync(cfg, JSON.stringify({ repos: { [repo]: { type: 'github', owner: 'acme', repo: 'demo' } } }));
	const prior = process.env['INSRC_REPO_CONFIG'];
	process.env['INSRC_REPO_CONFIG'] = cfg;
	try {
		const c = await assemblePushContext(ctxOf(repo, 'tracker.push')) as unknown as { epicBodyMd: string; stories: { bodyMd: string }[] };
		return { epicBodyMd: c.epicBodyMd, storyBodyMd: c.stories[0]!.bodyMd };
	} finally {
		if (prior === undefined) delete process.env['INSRC_REPO_CONFIG']; else process.env['INSRC_REPO_CONFIG'] = prior;
	}
}

test('requireApprovedEpic and readPlanUpstream return the stored Define with its approved notes; plan sees the Story notes', async () => {
	const repo = epicRepo();
	try {
		const { first, second, glob, gone, local } = await addNotes(repo);
		const epic = requireApprovedEpic(repo, HASH);
		assert.equal(epic.body.stories[0]!.acceptanceCriteria[1]!.then, 't2', 'the stored text is unchanged');
		const views = new Map((epic.definitionNotes ?? []).map(n => [n.amendmentId, n]));
		assert.equal(views.get(first)!.replacedBy, second);
		assert.equal(views.get(gone)!.orphaned, true);
		const up = readPlanUpstream(repo, HASH, 's1');
		assert.deepEqual(up.definitionNotes?.map(n => n.amendmentId), [first, second, glob, gone, local]);
		const plan = await promptOf('plan', repo);
		assert.ok(plan.includes(`- Story s1 criterion ac2: original "Given g2, when w2, then t2.". Retired (${second}). Reason: ac2 no longer applies Replaces the earlier note ${first} (Now reads: First rewording of ac2. Reason: ac2 was ambiguous).`), plan);
		assert.ok(plan.includes(`- constraint k1: original "Global rule". Now reads: Reworded global rule (${glob}). Reason: k1 was too strict`));
		assert.ok(plan.includes(`- Story s1 local constraint k9: original "Local rule". Now reads: Reworded local rule (${local})`));
		assert.equal(plan.includes('Earlier notes, replaced'), false, 'earlier notes sit beside their item, not in a separate list');
		assert.ok(plan.includes(`Notes on items no longer in the Define (listed apart, never attached to another item):\n- Story s1 criterion ac9: Retired (${gone}). Reason: ac9 was dropped`));
	} finally { rmSync(repo, { recursive: true, force: true }); }
});

test('the design.story and design.epic contexts show each note beside the original item text, and notes on removed items apart', async () => {
	const repo = epicRepo();
	try {
		const { first, second, glob, gone, local } = await addNotes(repo);
		for (const wf of ['design.story', 'design.epic'] as const) {
			const p = await promptOf(wf, repo);
			assert.match(p, /"then": "t2",\s*"operationalizes": \[\],\s*"note": \{\s*"status": "retired",\s*"reason": "ac2 no longer applies"/, `${wf}: ac2 keeps its text with the current note`);
			assert.match(p, new RegExp(`"earlierNotes": \\[\\s*\\{\\s*"status": "replaced",\\s*"text": "First rewording of ac2",\\s*"reason": "ac2 was ambiguous",\\s*"amendmentId": "${first}"`), `${wf}: the earlier note is shown as replaced, with its wording and reason`);
			assert.ok(p.includes(second));
			assert.match(p, /"text": "Global rule",[\s\S]*?"note": \{\s*"status": "replaced",\s*"text": "Reworded global rule"/, `${wf}: k1 keeps its text with the note`);
			assert.ok(p.includes(glob));
			assert.match(p, /"text": "Local rule",[\s\S]*?"note": \{\s*"status": "replaced",\s*"text": "Reworded local rule"/, `${wf}: k9 keeps its text with the note`);
			assert.ok(p.includes(local));
			assert.match(p, /notesOnRemovedItems|items no longer in the Define/, `${wf}: removed-item notes listed apart`);
			assert.ok(p.includes(gone));
		}
	} finally { rmSync(repo, { recursive: true, force: true }); }
});

test('the tracker context shows the note beside the criterion and the constraint, and lists removed-item notes apart', async () => {
	const repo = epicRepo();
	try {
		const { first, second, glob, gone, local } = await addNotes(repo);
		const { epicBodyMd, storyBodyMd } = await trackerBodies(repo);
		assert.ok(storyBodyMd.includes(`- **ac2:** Given g2, when w2, then t2.\n  - _Definition note:_ Retired (${second}). Reason: ac2 no longer applies Replaces the earlier note ${first} (Now reads: First rewording of ac2. Reason: ac2 was ambiguous).`), storyBodyMd);
		assert.ok(storyBodyMd.includes(`## Local constraints\n- **k9** (invariant): Local rule\n  - _Definition note:_ Now reads: Reworded local rule (${local}). Reason: k9 was unclear`), storyBodyMd);
		assert.ok(epicBodyMd.includes(`- **k1** (convention): Global rule\n  - _Definition note:_ Now reads: Reworded global rule (${glob}). Reason: k1 was too strict`), epicBodyMd);
		assert.ok(epicBodyMd.includes(`## Notes on removed items\n\n- criterion:s1:ac9: Retired (${gone}). Reason: ac9 was dropped`), epicBodyMd);
		// the push execute prompt carries the noted bodies verbatim
		const prompt = await pushExecutePrompt(repo);
		assert.ok(prompt.includes('DEFINITION NOTES:'), prompt);
		assert.ok(prompt.includes(epicBodyMd) && prompt.includes(storyBodyMd), 'both noted bodies are in the push prompt');
	} finally { rmSync(repo, { recursive: true, force: true }); }
});

test('a Define with no notes reads exactly as before in every reader', async () => {
	const repo = epicRepo();
	try {
		const epic = requireApprovedEpic(repo, HASH);
		assert.deepEqual(epic, readDefineArtifact(repo, HASH), 'the stored Define, with no added field');
		assert.equal('definitionNotes' in epic, false);
		assert.equal('definitionNotes' in readPlanUpstream(repo, HASH, 's1'), false);
		for (const wf of ['design.story', 'design.epic', 'plan'] as const) {
			const p = await promptOf(wf, repo);
			assert.equal(/"note":|definition note|notesOnRemovedItems/i.test(p), false, `${wf} shows no note`);
		}
		const { epicBodyMd, storyBodyMd } = await trackerBodies(repo);
		assert.equal(storyBodyMd, ['## User value', 'uv', '', '## Acceptance criteria', '- **ac1:** Given g, when w, then t.', '- **ac2:** Given g2, when w2, then t2.'].join('\n'));
		assert.ok(epicBodyMd.includes('## Constraints\n\n- **k1** (convention): Global rule\n\n## Stories'), epicBodyMd);
		assert.equal(epicBodyMd.includes('Notes on removed items'), false);
		assert.equal((await pushExecutePrompt(repo)).includes('DEFINITION NOTES'), false, 'no notes: the push prompt is as before');
	} finally { rmSync(repo, { recursive: true, force: true }); }
});

const TASK: ResolvedTask = {
	level: 'task', epicHash: HASH, epicSlug: 'notes', createdAt: AT, storyId: 's1', taskId: 't1',
	workflowId: 'E20260101d4e5f6a7:S001:T001', slug: 'E20260101d4e5f6a7-S001-T001',
	task: { id: 't1', title: 'Do it', summary: 'Do the thing.', size: 'S', order: 1, dependsOn: [], derivedFrom: ['c1'], acceptanceChecks: ['It works.'], tests: [] },
};

test('the build implement prompt shows the Story notes beside the original text, and nothing when there are none', async () => {
	const repo = epicRepo();
	try {
		const before = renderImplementPrompt(repo, TASK, '');
		assert.equal(/definition note/i.test(before), false, 'no notes, no lines');
		const { first, second, glob, gone } = await addNotes(repo);
		const after = renderImplementPrompt(repo, TASK, '');
		assert.ok(after.includes(`- Story s1 criterion ac2: original "Given g2, when w2, then t2.". Retired (${second}). Reason: ac2 no longer applies Replaces the earlier note ${first} (Now reads: First rewording of ac2. Reason: ac2 was ambiguous).`), after);
		assert.ok(after.includes(`- constraint k1: original "Global rule". Now reads: Reworded global rule (${glob})`));
		assert.ok(after.includes(`Notes on items no longer in the Define (listed apart, never attached to another item):\n- Story s1 criterion ac9: Retired (${gone})`));
		assert.equal(after.replace(/\n\nApproved definition notes[\s\S]*?(?=\n\n## The smallest complete change)/, ''), before, 'the notes are the only addition');
		// a Story LLD gone stale after admission (its HLD base no longer matches) still gives build the notes
		const lldPath = artifactJsonPath(repo, lldArtifactId(HASH, 's1'));
		const lldBefore = readFileSync(lldPath, 'utf8');
		const lld = JSON.parse(lldBefore) as { meta: Record<string, unknown> };
		writeFileSync(lldPath, JSON.stringify({ ...lld, meta: { ...lld.meta, hldEffectiveHash: 'an-older-hld' } }));
		assert.throws(() => readPlanUpstream(repo, HASH, 's1'), 'the plan upstream refuses the stale LLD');
		assert.equal(renderImplementPrompt(repo, TASK, ''), after, 'a stale LLD does not hide the notes from build');
		writeFileSync(lldPath, lldBefore);
		// a Define that is no longer approved shows no notes, as plan's gate would refuse it
		const head = JSON.parse(readFileSync(artifactJsonPath(repo, defineArtifactId(HASH)), 'utf8')) as { meta: { lifecycle: { status: string } } };
		head.meta.lifecycle.status = 'draft';
		writeFileSync(artifactJsonPath(repo, defineArtifactId(HASH)), JSON.stringify(head));
		assert.equal(renderImplementPrompt(repo, TASK, ''), before, 'an unapproved Define gives build no notes');
	} finally { rmSync(repo, { recursive: true, force: true }); }
});

test('two notes on a removed item: the earlier is shown as replaced by the later in plan, build, the design contexts and the tracker', async () => {
	const repo = epicRepo();
	try {
		const { gone } = await addNotes(repo);
		const later = await approvedNote(repo, 6, { type: 'definition.supersede', target: { kind: 'criterion', storyId: 's1', criterionId: 'ac9' }, effect: { kind: 'replaced', text: 'ac9 moved to s2' }, reason: 'ac9 was moved' });
		const replacedLine = `- Story s1 criterion ac9: Retired (${gone}). Reason: ac9 was dropped Replaced by ${later}.`;
		assert.ok((await promptOf('plan', repo)).includes(replacedLine), 'plan');
		assert.ok(renderImplementPrompt(repo, TASK, '').includes(replacedLine), 'build');
		for (const wf of ['design.story', 'design.epic'] as const) {
			assert.match(await promptOf(wf, repo), new RegExp(`"amendmentId": "${gone}",[\\s\\S]*?"replacedBy": "${later}"`), wf);
		}
		const { epicBodyMd } = await trackerBodies(repo);
		assert.ok(epicBodyMd.includes(`- criterion:s1:ac9: Retired (${gone}). Reason: ac9 was dropped Replaced by ${later}.`), epicBodyMd);
	} finally { rmSync(repo, { recursive: true, force: true }); }
});

// --- t6: the DEF page and its re-renders -------------------------------------------------------------------------

const defPage = (repo: string): string => readFileSync(defineArtifactPaths(repo, HASH, AT, 'epic', 'notes').md, 'utf8');

/** The page lines t6 adds for the addNotes fixture. */
function assertNotedPage(page: string, ids: { first: string; second: string; glob: string; gone: string; local: string }, where: string): void {
	assert.ok(page.includes(`- **ac2:** Given g2, when w2, then t2.\n  - _Definition note:_ Retired (${ids.second}). Reason: ac2 no longer applies Replaces the earlier note ${ids.first} (Now reads: First rewording of ac2. Reason: ac2 was ambiguous).`), `${where}: the criterion keeps its text with the note\n${page}`);
	assert.ok(page.includes(`| \`k1\` | convention | Global rule<br>_Definition note:_ Now reads: Reworded global rule (${ids.glob}). Reason: k1 was too strict |`), `${where}: the constraint row keeps its text with the note`);
	assert.ok(page.includes(`- \`k9\` (invariant) Local rule [[c1]]\n  - _Definition note:_ Now reads: Reworded local rule (${ids.local}). Reason: k9 was unclear`), `${where}: the local constraint keeps its text with the note`);
	assert.ok(page.includes(`## Notes on removed items\n\n- Story s1 criterion ac9: Retired (${ids.gone}). Reason: ac9 was dropped`), `${where}: removed-item notes are listed apart`);
}

test('renderDefinePage shows each note beside its item with its reason and deciding record, and a Define with no notes renders byte-for-byte as before', async () => {
	const repo = epicRepo();
	try {
		const stored = readDefineArtifact(repo, HASH);
		const before = renderDefinePage(stored);
		assert.equal(renderDefinePage(getEffectiveDefinition(repo, HASH, stored)), before, 'no notes: byte-for-byte the same page');
		const ids = await addNotes(repo);
		const decided = await approvedNote(repo, 7, { type: 'definition.supersede', target: { kind: 'criterion', storyId: 's1', criterionId: 'ac1' }, effect: { kind: 'replaced', text: 'Given g, when w, then t and u' }, reason: 'u was missing', decidingRecord: `HLD-${HASH}` });
		const page = renderDefinePage(getEffectiveDefinition(repo, HASH, stored));
		assertNotedPage(page, ids, 'renderDefinePage');
		assert.ok(page.includes(`- **ac1:** Given g, when w, then t.\n  - _Definition note:_ Now reads: Given g, when w, then t and u (${decided}; HLD-${HASH}). Reason: u was missing`), 'the deciding record is shown');
		assert.equal(renderDefinePage(stored), before, 'the stored Define alone still renders as before');
		// a later note on ac1 replaces the one with a deciding record, which keeps it on the page
		const latest = await approvedNote(repo, 8, { type: 'definition.supersede', target: { kind: 'criterion', storyId: 's1', criterionId: 'ac1' }, effect: { kind: 'retired' }, reason: 'ac1 folded into ac2' });
		const replacedPage = renderDefinePage(getEffectiveDefinition(repo, HASH, stored));
		// a note spanning lines stays inside its table cell and its sub-bullet
		const multi = await approvedNote(repo, 9, { type: 'definition.supersede', target: { kind: 'constraint', constraintId: 'k1' }, effect: { kind: 'replaced', text: 'Line one\nline two' }, reason: 'first reason line\nsecond reason line' });
		const local2 = await approvedNote(repo, 10, { type: 'definition.supersede', target: { kind: 'constraint', constraintId: 'k9', storyId: 's1' }, effect: { kind: 'retired' }, reason: 'gone\nfor good' });
		const multiPage = renderDefinePage(getEffectiveDefinition(repo, HASH, stored));
		const row = multiPage.split('\n').find(l => l.startsWith('| `k1` |'))!;
		assert.ok(row.endsWith('| [[c1]] |') && row.includes(`Now reads: Line one<br>line two (${multi}). Reason: first reason line<br>second reason line`), `the k1 row stays one line\n${row}`);
		assert.ok(multiPage.includes(`  - _Definition note:_ Retired (${local2}). Reason: gone\n    for good`), 'a multi-line note stays inside its sub-bullet');
		assert.ok(replacedPage.includes(`- **ac1:** Given g, when w, then t.\n  - _Definition note:_ Retired (${latest}). Reason: ac1 folded into ac2 Replaces the earlier note ${decided}; HLD-${HASH} (Now reads: Given g, when w, then t and u. Reason: u was missing).`), `a replaced note keeps its deciding record\n${replacedPage}`);
	} finally { rmSync(repo, { recursive: true, force: true }); }
});

test('every DEF page re-render path keeps the notes: extend, tracker link, question resolution, revise and the tracker auto-push relink', async () => {
	// extend (appendStoryToDefine), tracker link (linkDocsToIssues), question resolution (recordResolution), revise
	const repo = epicRepo();
	try {
		const ids = await addNotes(repo);
		appendStoryToDefine(repo, HASH, { id: 's2', title: 'Two', userValue: 'uv2', dependsOn: [], acceptanceCriteria: [{ id: 'ac1', given: 'a', when: 'b', then: 'c', operationalizes: [] }] } as never);
		assertNotedPage(defPage(repo), ids, 'extend');
		writeFileSync(defineArtifactPaths(repo, HASH, AT, 'epic', 'notes').md, 'stale');
		linkDocsToIssues(repo, HASH, 'notes', { epicRef: 'acme/demo#1' });
		assertNotedPage(defPage(repo), ids, 'tracker link');
		writeFileSync(defineArtifactPaths(repo, HASH, AT, 'epic', 'notes').md, 'stale');
		await recordResolution(repo, 'define', HASH, undefined, questionId('Which page layout?'), 'ignored', undefined, 'not needed', { commit: false });
		assertNotedPage(defPage(repo), ids, 'question resolution');
		writeFileSync(defineArtifactPaths(repo, HASH, AT, 'epic', 'notes').md, 'stale');
		const id = defineArtifactId(HASH);
		const head = JSON.parse(readFileSync(artifactJsonPath(repo, id), 'utf8')) as { body: Record<string, unknown> };
		const { service } = createRepoLifecycle(repo);
		const r = await handleWorkflowRevise({ repo, artifactPath: id, expectedHeadHash: headHashOf(readFileSync(artifactJsonPath(repo, id), 'utf8')), body: { ...head.body, problem: 'Readers show approved wording changes. Revised.' }, reason: 'clarify the problem' }, { lifecycleFor: () => service });
		assert.equal('error' in r, false, JSON.stringify(r));
		assertNotedPage(defPage(repo), ids, 'revise');
	} finally { rmSync(repo, { recursive: true, force: true }); }

	// the tracker auto-push relink (autoPushEpicOnHld), on the approve-fallback kit's Epic
	const fx = seedKit();
	try {
		const note = `AMD-${KIT_HASH}-1`;
		await proposeAmendment(fx.repo, {
			id: note, epicHash: KIT_HASH, epicSlug: KIT_SLUG, hldBaseRunId: '', definitionBaseHash: baseOf(fx.repo, KIT_HASH),
			amendment: { type: 'definition.supersede', target: { kind: 'constraint', constraintId: 'k1' }, effect: { kind: 'retired' }, reason: 'the sidebar is gone' },
			rationale: 'r', citations: [], proposedBy: { workflow: 'definition-note', runId: 'r', stepId: 'propose' }, proposedAt: '2026-12-29T00:00:00Z', status: 'pending',
		});
		await approveAmendment(fx.repo, note, 'tester');
		const t = fakeTracker();
		await via(t)(async () => await autoPushEpicOnHld(fx.hld));
		const page = readFileSync(defineArtifactPaths(fx.repo, KIT_HASH, KIT_CREATED, 'epic', KIT_SLUG).md, 'utf8');
		assert.ok(page.includes(`| \`k1\` | convention | Reuse the sidebar<br>_Definition note:_ Retired (${note}). Reason: the sidebar is gone |`), `tracker auto-push relink\n${page}`);
	} finally { fx.cleanup(); }
});

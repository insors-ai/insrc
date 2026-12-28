import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { History } from '../../artifact-core/history.js';
import type { Actor } from '../../artifact-core/types.js';
import { artifactJsonPath } from '../../storage.js';
import { readBinding } from '../../tracker/binding.js';
import { H, setKit, threeRows, taskId } from '../../tasks/__tests__/task-set-kit.js';
import { citations } from '../../tasks/__tests__/task-kit.js';
import { applyConversion, CONVERSION_RULES, migrateHeads, PROGRESS_FILE } from '../apply.js';
import type { ApplyStep } from '../apply.js';
import { planConversion } from '../plan.js';
import { MANUAL_UNDO } from '../rollback.js';
import { ConversionIncomplete, ConversionRefused } from '../types.js';
import { legacyRepo as legacyFixture } from './legacy-repo.js';
import type { ConversionDeps } from '../types.js';

const MIGRATION: Actor = { id: 'insrc:migration', kind: 'system', properties: {} };
const AT = '2026-10-10T00:00:00.000Z';
const ref = (entityId: string) => ({ entityId, type: 'github:issue', relation: 'tracked-by' });

const STEPS: ApplyStep[] = ['rename', 'stamp', 'amendments', 'feedback', 'migrate', 'units', 'tasks', 'story-history', 'marker'];

function legacyRepo(kit: ReturnType<typeof setKit>): { put(id: string, v: unknown): void; commit(): void; git(...a: string[]): string } {
	const repo = kit.k.repo;
	const git = (...a: string[]): string => execFileSync('git', ['-C', repo, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
	git('init', '-q', '-b', 'main'); git('config', 'user.email', 't@e.com'); git('config', 'user.name', 'T');
	mkdirSync(join(repo, '.insrc', 'artifacts'), { recursive: true });
	return {
		put: (id, v) => writeFileSync(join(repo, '.insrc', 'artifacts', `${id}.json`), JSON.stringify(v, null, 2) + '\n'),
		commit: () => { git('add', '-A'); git('commit', '-q', '-m', 'legacy'); },
		git,
	};
}

describe('convert-apply', () => {
	it('convert-apply.test.ts: apply converts every artifact in the stated order and refuses while the delivery reader reads legacy stamps', async () => {
		const kit = setKit();
		try {
			const r = legacyRepo(kit);
			const meta = (extra: Record<string, unknown>) => ({ epicHash: H, createdAt: AT, epicCreatedAt: AT, revision: 2, ...extra });
			r.put(`DEF-${H}`, { meta: meta({ workflow: 'define', approvedAt: AT, envelope: { description: '', references: [], binding: { reference: ref('o/r#1'), createdAtRevision: 1, posted: [] } } }), body: { stories: [{ id: 'S001', title: 'First' }] }, citations: [] });
			r.put(`LLD-${H}-S001`, { meta: meta({ workflow: 'design.story', storyId: 'S001', approvedAt: AT, envelope: { description: '', references: [], binding: { reference: ref('o/r#2'), createdAtRevision: 1, posted: [] } } }),
				body: { goal: 'g', feedback: [{ id: 'f1', author: 'Alice', timestamp: AT, comment: 'tighten', target: { file: 'x.md' } }] }, citations: [] });
			r.put(`PLAN-${H}-S001`, { meta: meta({ workflow: 'plan', storyId: 'S001', approvedAt: AT }), body: { tasks: threeRows() }, citations });
			r.put(`BUILD-${H}-S001`, { meta: meta({ workflow: 'build', storyId: 'S001' }), body: { tasks: [{ id: 't1', passed: true }, { id: 't2', passed: true }, { id: 't3', passed: false }] }, citations: [] });
			r.put(`AMD-${H}-1`, { id: `AMD-${H}-1`, epicHash: H, hldBaseRunId: 'wf-1', amendment: { type: 'sharedContract.fieldAdd', contractId: 'sc1', field: { name: 'x', type: 'string', optional: false, purpose: 'p' }, breaking: false },
				rationale: 'because', citations: [], proposedBy: { workflow: 'design.story', storyId: 'S001' }, proposedAt: AT, status: 'approved', approvedAt: AT, approvedBy: 'subho' });
			r.commit();

			const history = new History(kit.k.sidecar);
			const deps = { store: kit.k.store, history, taskSets: kit.sets, now: () => new Date('2026-10-22T00:00:00.000Z'), actor: MIGRATION } as unknown as ConversionDeps;
			const plan = await planConversion(kit.k.repo, { rules: CONVERSION_RULES });
			assert.deepEqual(plan.problems, []);

			// refused while the delivery reader reads the legacy stamps: nothing is written
			await assert.rejects(applyConversion(kit.k.repo, plan, deps, { deliveryReadsLifecycle: () => false }), (e: unknown) => e instanceof ConversionRefused && /legacy approval and review stamps/.test(e.message));
			assert.equal(r.git('status', '--porcelain').trim(), '', 'the refusal changed no file');
			assert.equal(existsSync(join(kit.k.repo, PROGRESS_FILE)), false);

			// refused when the tree changed since the preview
			writeFileSync(join(kit.k.repo, '.insrc/artifacts', `PLAN-${H}-S001.json`), readFileSync(join(kit.k.repo, '.insrc/artifacts', `PLAN-${H}-S001.json`), 'utf8').replace('"revision": 2', '"revision": 3'));
			await assert.rejects(applyConversion(kit.k.repo, plan, deps, { deliveryReadsLifecycle: () => true }), (e: unknown) => e instanceof ConversionRefused && /uncommitted|changed since/.test(e.message));
			r.git('checkout', '-q', '--', '.');

			// apply, with the steps in the stated order
			const seen: ApplyStep[] = [];
			const result = await applyConversion(kit.k.repo, plan, deps, { deliveryReadsLifecycle: () => true, seams: { afterStep: s => { seen.push(s); } } });
			assert.deepEqual(seen, STEPS);
			assert.equal(result.markerWritten, true, 'the marker is the last write');
			assert.deepEqual(result.verification?.differences, [], 'and the converted repository reads as the legacy one did');
			assert.deepEqual(result.written.map(c => c.rule).filter((x, i, a) => a.indexOf(x) === i), ['rename-id', 'convert-amendment', 'convert-feedback', 'migrate-head', 'create-epic', 'create-story', 'create-tasks', 'move-binding', 'move-story-history'].filter(x => result.written.some(c => c.rule === x)));

			// every artifact is converted: ids lower-case, lifecycle on each head, revision, status and approval kept
			assert.equal(existsSync(artifactJsonPath(kit.k.repo, `LLD-${H}-S001`)), false);
			for (const id of [`DEF-${H}`, `LLD-${H}-s1`, `PLAN-${H}-s1`, `BUILD-${H}-s1`, `AMD-${H}-1`]) {
				const head = await kit.k.store.read(id);
				assert.ok(head.lifecycle.revision.contentHash.length > 0, `${id} has a content hash`);
				assert.equal(head.lifecycle.status, id.startsWith('BUILD') ? 'draft' : 'approved', id);
			}
			assert.equal((await kit.k.store.read(`LLD-${H}-s1`)).lifecycle.revision.number, 2);
			const lld = JSON.parse(readFileSync(artifactJsonPath(kit.k.repo, `LLD-${H}-s1`), 'utf8')) as { body: Record<string, unknown> };
			assert.equal(lld.body['feedback'], undefined, 'body.feedback is stripped');
			assert.deepEqual((await history.feedback(`LLD-${H}-s1`)).map(f => f.id), ['f1']);

			// EPIC, STORY and Task heads exist with the bindings moved; the rounds are back-filled
			assert.equal(readBinding(kit.k.repo, `EPIC-${H}`)?.reference.entityId, 'o/r#1');
			assert.equal(readBinding(kit.k.repo, `STORY-${H}-s1`)?.reference.entityId, 'o/r#2');
			assert.equal(readBinding(kit.k.repo, `DEF-${H}`), undefined);
			assert.equal((await kit.k.store.read(`STORY-${H}-s1`)).parent?.entityId, `EPIC-${H}`);
			assert.deepEqual((await kit.k.store.childrenOf(`STORY-${H}-s1`)).filter(id => id.startsWith('TASK-')), [taskId(1), taskId(2), taskId(3)]);
			const rounds = async (n: number) => (await history.log(taskId(n))).filter(e => (e.outcome?.data as { kind?: string } | undefined)?.kind === 'build-round').length;
			assert.deepEqual([await rounds(1), await rounds(2), await rounds(3)], [1, 1, 0]);

			// a second apply from the converted tree changes no head
			const before = r.git('status', '--porcelain');
			const again = await applyConversion(kit.k.repo, await planConversion(kit.k.repo, { rules: CONVERSION_RULES, resume: true }), deps, { deliveryReadsLifecycle: () => true });
			assert.deepEqual(again.written, []);
			assert.equal(r.git('status', '--porcelain'), before);
		} finally { kit.done(); }
	});
	it('convert-apply.test.ts: migrateHeads with an id filter leaves heads outside the filter unchanged with no new log entries', async () => {
		const kit = setKit();
		try {
			const dir = join(kit.k.repo, '.insrc', 'artifacts');
			mkdirSync(dir, { recursive: true });
			const legacy = (id: string) => ({ meta: { workflow: 'design.story', epicHash: H, storyId: id, createdAt: AT, epicCreatedAt: AT, revision: 1, approvedAt: AT }, body: { goal: id }, citations: [] });
			const inside = `LLD-${H}-s1`;
			const outside = `LLD-${H}-s2`;
			for (const id of [inside, outside]) writeFileSync(join(dir, `${id}.json`), JSON.stringify(legacy(id.endsWith('s1') ? 's1' : 's2'), null, 2) + '\n');
			const before = readFileSync(join(dir, `${outside}.json`), 'utf8');
			const history = new History(kit.k.sidecar);
			const deps = { store: kit.k.store, history, taskSets: kit.sets, now: () => new Date('2026-10-22T00:00:00.000Z'), actor: MIGRATION } as unknown as ConversionDeps;

			assert.equal(await migrateHeads(kit.k.repo, deps, undefined, new Set([inside])), 1);
			assert.notEqual(JSON.parse(readFileSync(join(dir, `${inside}.json`), 'utf8')).meta.lifecycle, undefined, 'the head in the filter is migrated');
			assert.equal(readFileSync(join(dir, `${outside}.json`), 'utf8'), before, 'the head outside the filter is byte for byte unchanged');
			assert.equal((await history.log(outside)).length, 0, 'and has no log entry');
			assert.ok((await history.log(inside)).length > 0, 'the migrated head has its entries');
			assert.equal(await migrateHeads(kit.k.repo, deps, undefined, new Set()), 0, 'an empty filter examines nothing');
		} finally { kit.done(); }
	});

	it('convert-apply.test.ts: the full conversion migrates the same heads as before with no id filter', async () => {
		const kit = setKit();
		try {
			const dir = join(kit.k.repo, '.insrc', 'artifacts');
			mkdirSync(dir, { recursive: true });
			const ids = [`LLD-${H}-s1`, `LLD-${H}-s2`];
			for (const id of ids) writeFileSync(join(dir, `${id}.json`), JSON.stringify({ meta: { workflow: 'design.story', epicHash: H, storyId: id.slice(-2), createdAt: AT, epicCreatedAt: AT, revision: 1, approvedAt: AT }, body: { goal: id }, citations: [] }, null, 2) + '\n');
			const history = new History(kit.k.sidecar);
			const deps = { store: kit.k.store, history, taskSets: kit.sets, now: () => new Date('2026-10-22T00:00:00.000Z'), actor: MIGRATION } as unknown as ConversionDeps;
			assert.equal(await migrateHeads(kit.k.repo, deps, undefined), 2, 'without a filter every head with a legacy field is migrated');
			for (const id of ids) assert.notEqual(JSON.parse(readFileSync(join(dir, `${id}.json`), 'utf8')).meta.lifecycle, undefined);
			assert.equal(await migrateHeads(kit.k.repo, deps, undefined), 0, 'a second pass finds nothing to do');
		} finally { kit.done(); }
	});
	it('convert-apply.test.ts: apply on a git repository with no .insrc writes only the schema marker', async () => {
		const kit = setKit();
		try {
			const repo = kit.k.repo;
			const git = (...a: string[]): string => execFileSync('git', ['-C', repo, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
			git('init', '-q', '-b', 'main'); git('config', 'user.email', 't@e.com'); git('config', 'user.name', 'T');
			rmSync(join(repo, '.insrc'), { recursive: true, force: true });
			writeFileSync(join(repo, 'README.md'), 'x\n');
			// prose that mentions an old-style id is not a record: with no record nothing is renamed
			mkdirSync(join(repo, 'docs', 'epics'), { recursive: true });
			const note = 'See LLD-aaaaaaaaaaaaaaaa-S001 for the design.\n';
			writeFileSync(join(repo, 'docs', 'epics', 'note.md'), note);
			git('add', '-A'); git('commit', '-q', '-m', 'no workflow records');
			const deps = { store: kit.k.store, history: new History(kit.k.sidecar), taskSets: kit.sets, now: () => new Date('2026-10-22T00:00:00.000Z'), actor: MIGRATION } as unknown as ConversionDeps;
			const plan = await planConversion(repo, { rules: CONVERSION_RULES });
			assert.deepEqual([plan.changes, plan.problems], [[], []]);
			// stopping before the marker writes nothing at all
			const stopped = await applyConversion(repo, plan, deps, { deliveryReadsLifecycle: () => true, stopBeforeMarker: true });
			assert.equal(stopped.markerWritten, false);
			assert.equal(git('status', '--porcelain', '--untracked-files=all').trim(), '', 'nothing is written when stopped before the marker');
			// the repair tool's preview (anySchema, its own rules) still runs its rules on a repository with no head
			const repairPlan = await planConversion(repo, { anySchema: true, resume: true, rules: [() => ({ changes: [{ rule: 'rename-id', artifactId: 'x', detail: 'stub' }] })] });
			assert.equal(repairPlan.changes.length, 1);
			// a failure after the only write (the marker) removes it again
			const failed = await applyConversion(repo, plan, deps, { deliveryReadsLifecycle: () => true, seams: { afterStep: () => { throw new Error('after the marker'); } } }).then(() => undefined, (e: unknown) => e);
			assert.ok(failed instanceof ConversionIncomplete);
			assert.equal(git('status', '--porcelain', '--untracked-files=all').trim(), '', 'the marker is removed again');
			const progressSeen: boolean[] = [];
			const result = await applyConversion(repo, plan, deps, { deliveryReadsLifecycle: () => true, seams: { afterStep: () => { progressSeen.push(existsSync(join(repo, PROGRESS_FILE))); } } });
			assert.equal(result.markerWritten, true);
			assert.deepEqual(result.written, []);
			assert.ok(progressSeen.length > 0 && progressSeen.every(p => !p), 'no progress file is written at any step');
			assert.deepEqual(readdirSync(join(repo, '.insrc')), ['schema.json'], 'nothing but the marker under .insrc');
			assert.equal(JSON.parse(readFileSync(join(repo, '.insrc', 'schema.json'), 'utf8')).version, 2);
			assert.deepEqual(git('status', '--porcelain', '--untracked-files=all').trim().split('\n'), ['?? .insrc/schema.json'], 'the marker is the only change');
			assert.equal(readFileSync(join(repo, 'docs', 'epics', 'note.md'), 'utf8'), note, 'the note is not rewritten');
		} finally { kit.done(); }
	});

	it('convert-apply.test.ts: apply on a repository with lifecycle-shaped heads and no marker succeeds and writes the marker', async () => {
		const r = legacyFixture();
		try {
			await applyConversion(r.repo, await planConversion(r.repo, { rules: CONVERSION_RULES }), r.deps, { deliveryReadsLifecycle: () => true });
			// a record ended as superseded is kept as it is too
			await r.kit.service.apply(`LLD-${H}-s3`, 'supersede', MIGRATION, { supersededBy: { entityId: `LLD-${H}-s1`, type: 'artifact', relation: 'superseded-by' } });
			rmSync(join(r.repo, '.insrc', 'schema.json'));
			r.git('add', '-A'); r.git('commit', '-q', '-m', 'written in the new shape, without the marker');
			const statuses = async (): Promise<string[]> => Promise.all([`DEF-${H}`, `LLD-${H}-s1`, `LLD-${H}-s2`, `LLD-${H}-s3`, `AMD-${H}-1`].map(async id => (await r.kit.k.store.read(id)).lifecycle.status));
			const before = await statuses();
			assert.deepEqual(before, ['approved', 'approved', 'draft', 'superseded', 'approved']);
			const plan = await planConversion(r.repo, { rules: CONVERSION_RULES });
			assert.deepEqual(plan.problems, []);
			const result = await applyConversion(r.repo, plan, r.deps, { deliveryReadsLifecycle: () => true });
			assert.equal(result.markerWritten, true);
			assert.deepEqual(result.verification?.differences, [], 'it reads as it did before');
			assert.equal(JSON.parse(readFileSync(join(r.repo, '.insrc', 'schema.json'), 'utf8')).version, 2);
			assert.deepEqual(await statuses(), before, 'every record keeps its status');
		} finally { r.done(); }
	});
	// a step that leaves a head unconverted: after the Story history step, DEF loses its lifecycle, so the sweep refuses the marker
	const breakDef = (repo: string) => (step: ApplyStep): void => {
		if (step !== 'story-history') return;
		const path = artifactJsonPath(repo, `DEF-${H}`);
		const json = JSON.parse(readFileSync(path, 'utf8')) as { meta: Record<string, unknown> };
		delete json.meta['lifecycle'];
		writeFileSync(path, JSON.stringify(json));
	};
	const protectedStatus = (git: (...a: string[]) => string): string => git('status', '--porcelain', '--untracked-files=all', '--', '.insrc/artifacts', 'docs/epics').trim();

	it('convert-apply.test.ts: a part-way failure restores the committed state, removes the progress file, writes no marker and names each record', async () => {
		const r = legacyFixture();
		try {
			const plan = await planConversion(r.repo, { rules: CONVERSION_RULES });
			const head = r.git('rev-parse', 'HEAD').trim();
			const err = await applyConversion(r.repo, plan, r.deps, { deliveryReadsLifecycle: () => true, seams: { afterStep: breakDef(r.repo) } }).then(() => undefined, (e: unknown) => e);
			assert.ok(err instanceof ConversionIncomplete, String(err));
			assert.match(err.message, /failed in the marker step and was rolled back to the committed state/);
			assert.deepEqual(err.heads.map(h => h.artifactId), [`DEF-${H}`], 'the record that could not be converted is named');
			assert.ok(err.heads.every(h => h.reason.length > 0), 'each with its reason');
			assert.equal(err.restoreFailure, undefined);
			assert.equal(protectedStatus(r.git), '', 'git shows no change under the protected paths');
			assert.equal(existsSync(join(r.repo, PROGRESS_FILE)), false, 'no progress file');
			assert.equal(existsSync(join(r.repo, '.insrc', 'schema.json')), false, 'no marker');
			assert.equal(r.git('rev-parse', 'HEAD').trim(), head, 'nothing committed');

			// a generic failure in a step is named by its step
			const again = await applyConversion(r.repo, plan, r.deps, { deliveryReadsLifecycle: () => true, seams: { afterStep: s => { if (s === 'migrate') throw new Error('disk full'); } } }).then(() => undefined, (e: unknown) => e);
			assert.ok(again instanceof ConversionIncomplete);
			assert.deepEqual(again.heads, [{ artifactId: '.insrc/artifacts', reason: 'the migrate step failed: disk full' }]);
			assert.equal(protectedStatus(r.git), '');

			// a head whose write fails is named
			let n = 0;
			const third = await applyConversion(r.repo, plan, r.deps, { deliveryReadsLifecycle: () => true, seams: { headSeams: { beforeHeadWrite: () => { n += 1; if (n === 2) throw new Error('write refused'); } } } }).then(() => undefined, (e: unknown) => e);
			assert.ok(third instanceof ConversionIncomplete);
			assert.equal(third.heads.length, 1);
			assert.match(third.heads[0]?.artifactId ?? '', /^[A-Z]+-[0-9a-f]{16}/, 'the record whose write failed');
			assert.equal(third.heads[0]?.reason, 'write refused');
			assert.equal(protectedStatus(r.git), '');

			// a failure after the marker was written removes the marker too
			const fourth = await applyConversion(r.repo, plan, r.deps, { deliveryReadsLifecycle: () => true, seams: { afterStep: s => { if (s === 'marker') throw new Error('after the marker'); } } }).then(() => undefined, (e: unknown) => e);
			assert.ok(fourth instanceof ConversionIncomplete);
			assert.equal(existsSync(join(r.repo, '.insrc', 'schema.json')), false, 'the marker written by the failed run is removed');
			assert.equal(existsSync(join(r.repo, PROGRESS_FILE)), false);
			assert.equal(protectedStatus(r.git), '');

			// and the repository converts cleanly afterwards
			const done = await applyConversion(r.repo, await planConversion(r.repo, { rules: CONVERSION_RULES }), r.deps, { deliveryReadsLifecycle: () => true });
			assert.equal(done.markerWritten, true);
			assert.deepEqual(done.verification?.differences, []);
		} finally { r.done(); }
	});

	it('convert-apply.test.ts: a failing restore reports both errors and the manual undo', async () => {
		const r = legacyFixture();
		try {
			const plan = await planConversion(r.repo, { rules: CONVERSION_RULES });
			// the restore fails after the marker step began: the marker is undone first, and the manual undo names it anyway
			const err = await applyConversion(r.repo, plan, r.deps, { deliveryReadsLifecycle: () => true, seams: { afterStep: breakDef(r.repo), beforeRestore: () => { throw new Error('permission denied'); } } }).then(() => undefined, (e: unknown) => e);
			assert.ok(err instanceof ConversionIncomplete, String(err));
			assert.match(err.message, /failed in the marker step, so it was not applied/, 'the conversion failure');
			assert.match(err.message, /the automatic restore also failed \(permission denied\)/, 'and the restore failure');
			assert.ok(err.message.includes(MANUAL_UNDO), 'naming the manual undo');
			assert.equal(err.restoreFailure?.includes(MANUAL_UNDO), true);
			assert.deepEqual(err.heads.map(h => h.artifactId), [`DEF-${H}`]);
			assert.equal(existsSync(join(r.repo, PROGRESS_FILE)), true, 'the progress file is kept, so a retry is refused until the tree is clean');
			await assert.rejects(applyConversion(r.repo, plan, r.deps, { deliveryReadsLifecycle: () => true }), /stopped part-way left .*restore the committed state .*or commit the changes first/);
			assert.equal(existsSync(join(r.repo, '.insrc', 'schema.json')), false, 'no marker');
			assert.ok(err.message.includes(`rm -f .insrc/schema.json; ${MANUAL_UNDO}`), 'the manual undo covers the marker too');
			// and each part runs even when another has nothing to do: in a shell, the undo leaves the protected paths clean
			execFileSync('sh', ['-c', `rm -f .insrc/schema.json; ${MANUAL_UNDO}`], { cwd: r.repo });
			assert.equal(protectedStatus(r.git), '', 'the manual undo restores the committed state');
			assert.equal(existsSync(join(r.repo, PROGRESS_FILE)), false);

		} finally { r.done(); }
	});
});

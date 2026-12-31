import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { migratedEntryId } from '../entry-ids.js';
import { PROGRESS_FILE } from '../apply.js';
import type { ApplyStep } from '../apply.js';
import { runConversion } from '../run.js';
import { legacyRepo } from './legacy-repo.js';
import type { LegacyRepo } from './legacy-repo.js';

const STEPS: ApplyStep[] = ['rename', 'stamp', 'amendments', 'feedback', 'migrate', 'units', 'tasks', 'story-history'];

/** Every file of the repository outside git, as it is. */
function bytesOf(repo: string): Record<string, string> {
	const out: Record<string, string> = {};
	const walk = (dir: string): void => {
		for (const n of readdirSync(dir, { withFileTypes: true })) {
			if (n.name === '.git') continue;
			const p = join(dir, n.name);
			if (n.isDirectory()) walk(p); else out[p.slice(repo.length)] = readFileSync(p, 'utf8');
		}
	};
	walk(repo);
	return out;
}

/** The same, with what differs by run replaced: the ids and the clock of the store and the wall clock of the lifecycle service (whatever day it is run), the repository's path; and the line files in line order. */
function normalized(repo: string): Record<string, string> {
	const out: Record<string, string> = {};
	for (const [file, text] of Object.entries(bytesOf(repo))) {
		const plain = text.split(repo).join('REPO').replace(/2026-10-20T12:00:\d\d\.\d{3}Z/g, 'STORE-CLOCK').replace(/\d{4}-\d\d-\d\dT(?!00:00:00\.000Z)\d\d:\d\d:\d\d\.\d{3}Z/g, 'WALL-CLOCK').replace(/store-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, 'store-RUN').replace(/\b[0-9a-f]{32}\b/g, 'ID');
		out[file] = file.endsWith('.jsonl') ? plain.split('\n').sort().join('\n') : plain;
	}
	return out;
}

async function migratedEntries(r: LegacyRepo): Promise<Record<string, number>> {
	const counts: Record<string, number> = {};
	for (const n of readdirSync(join(r.repo, '.insrc', 'artifacts')).filter(f => f.endsWith('.json'))) {
		const id = n.slice(0, -'.json'.length);
		const log = await r.deps.history.log(id).catch(() => []);
		counts[id] = log.filter(e => e.id === migratedEntryId(id)).length;
	}
	return counts;
}

describe('convert-repeat', () => {
	it('convert-repeat.test.ts: a second apply writes nothing more, and an apply crashed at each step is rolled back and then reruns cleanly', async () => {
		// the reference: an uninterrupted apply
		const ref = legacyRepo();
		let expected: Record<string, string>;
		try {
			const preview = await runConversion(ref.repo, 'preview', ref.deps);
			assert.equal(preview.mode, 'preview');
			assert.equal(preview.result, undefined);
			const report = await runConversion(ref.repo, 'apply', ref.deps, { deliveryReadsLifecycle: () => true });
			assert.equal(report.result?.markerWritten, true);
			assert.deepEqual(report.result?.verification?.differences, []);
			expected = normalized(ref.repo);
			const migrated = await migratedEntries(ref);
			assert.ok(Object.keys(migrated).length > 5);
			for (const [id, n] of Object.entries(migrated)) if (!/^(EPIC|STORY|TASKS?)-/.test(id)) assert.equal(n, 1, `${id} has one migrated entry`);

			// a second apply writes nothing: the bytes of every file are unchanged
			const before = bytesOf(ref.repo);
			const again = await runConversion(ref.repo, 'apply', ref.deps, { deliveryReadsLifecycle: () => true });
			assert.deepEqual(again.result?.written, []);
			assert.deepEqual(bytesOf(ref.repo), before);
		} finally { ref.done(); }

		// a crash after each step, and in the middle of the migration: the apply is rolled back to the committed state (no progress
		// file, no marker, git clean under the protected paths), and a rerun gives the result of the uninterrupted run
		const crashes: { name: string; options(): { seams: { afterStep?: (s: ApplyStep) => void; headSeams?: { beforeHeadWrite: () => void } } } }[] = [
			...[...STEPS, 'marker' as const].map(step => ({ name: `after ${step}`, options: () => ({ seams: { afterStep: (s: ApplyStep) => { if (s === step) throw new Error(`crash after ${step}`); } } }) })),
			{ name: 'in the migration of the second head', options: () => { let n = 0; return { seams: { headSeams: { beforeHeadWrite: () => { n += 1; if (n === 2) throw new Error('crash between a head\'s entries and its replace'); } } } }; } },
		];
		for (const crash of crashes) {
			const r = legacyRepo();
			try {
				await assert.rejects(runConversion(r.repo, 'apply', r.deps, { deliveryReadsLifecycle: () => true, ...crash.options() }), /rolled back to the committed state: crash/, crash.name);
				assert.equal(r.git('status', '--porcelain', '--untracked-files=all', '--', '.insrc/artifacts', 'docs/epics').trim(), '', `${crash.name}: rolled back`);
				assert.equal(existsSync(join(r.repo, PROGRESS_FILE)), false, `${crash.name}: no progress file`);
				assert.equal(existsSync(join(r.repo, '.insrc', 'schema.json')), false, `${crash.name}: no marker`);
				const done = await runConversion(r.repo, 'apply', r.deps, { deliveryReadsLifecycle: () => true });
				assert.equal(done.result?.markerWritten, true, `${crash.name}: the rerun finishes`);
				assert.deepEqual(done.result?.verification?.differences, [], `${crash.name}: and verifies against the first start`);
				assert.deepEqual(normalized(r.repo), expected, `${crash.name}: the result of an uninterrupted run`);
				for (const [id, n] of Object.entries(await migratedEntries(r))) if (!/^(EPIC|STORY|TASKS?)-/.test(id)) assert.equal(n, 1, `${crash.name}: ${id} has one migrated entry`);
			} finally { r.done(); }
		}
	});
	it('convert-repeat.test.ts: a leftover progress file with a dirty tree is refused, and with a clean tree it is removed', async () => {
		const r = legacyRepo();
		try {
			// what an older build's stopped run left: its progress file and a half-written head
			writeFileSync(join(r.repo, PROGRESS_FILE), JSON.stringify({ snapshot: [] }));
			const def = readdirSync(join(r.repo, '.insrc', 'artifacts')).find(n => n.startsWith('DEF-') && n.endsWith('.json'));
			assert.ok(def !== undefined);
			writeFileSync(join(r.repo, '.insrc', 'artifacts', def), '{"meta":{},"body":{}}');
			await assert.rejects(runConversion(r.repo, 'apply', r.deps, { deliveryReadsLifecycle: () => true }), /stopped part-way left \.insrc\/convert-progress\.json and uncommitted changes under .*restore the committed state \(git checkout .*or commit the changes first/);
			assert.equal(existsSync(join(r.repo, '.insrc', 'schema.json')), false, 'nothing is converted');

			// restored by hand: the stale progress file is removed and the conversion runs from the committed state
			r.git('checkout', '--', '.insrc/artifacts');
			const done = await runConversion(r.repo, 'apply', r.deps, { deliveryReadsLifecycle: () => true });
			assert.equal(done.result?.markerWritten, true);
			assert.deepEqual(done.result?.verification?.differences, []);
			assert.equal(existsSync(join(r.repo, PROGRESS_FILE)), false);

			// a run stopped after its marker but before removing its progress file: still refused while the tree is dirty
			writeFileSync(join(r.repo, PROGRESS_FILE), JSON.stringify({ snapshot: [] }));
			writeFileSync(join(r.repo, '.insrc', 'artifacts', 'stray.json'), '{}');
			await assert.rejects(runConversion(r.repo, 'apply', r.deps, { deliveryReadsLifecycle: () => true }), /stopped part-way/);
		} finally { r.done(); }
	});
});

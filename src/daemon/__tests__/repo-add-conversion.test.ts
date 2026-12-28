/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** repo.add's record-format status (sc5, Story e1bfe4a4 s4 t5): current, none, older offered or failed, and never a written file. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const HOME = realpathSync(mkdtempSync(join(tmpdir(), 'insrc-repo-add-conversion-')));
process.env['HOME'] = HOME;
const { buildHandlerRuntime } = await import('../handler-runtime.js');
const { classifyConversion } = await import('../repo-add-conversion.js');
const { closeGraphStore, setGraphStorePath } = await import('../../db/graph/store.js');
const { legacyRepo } = await import('../../workflow/convert/__tests__/legacy-repo.js');
const { writeRepoSchema } = await import('../../workflow/artifact-core/repo-schema.js');
const { handleRepoConvert } = await import('../repo-convert.js');
type Preview = import('../repo-add-conversion.js').ConversionPreview;

const listing = (dir: string): string[] => readdirSync(dir, { recursive: true }).map(String).sort();
const untouchable = (name: string): never => new Proxy({}, { get: () => { throw new Error(`${name} touched`); } }) as never;

/** The real repo.add handler over a temporary registry and repo-config.json, with a stand-in indexer. */
async function repoAdd(repo: string, preview?: Preview): Promise<{ ok: boolean; conversion: unknown }> {
	const dir = mkdtempSync(join(tmpdir(), 'insrc-rac-add-'));
	setGraphStorePath(join(dir, 'graph.lmdb'));
	const previous = process.env['INSRC_REPO_CONFIG'];
	process.env['INSRC_REPO_CONFIG'] = join(dir, 'repo-config.json');
	try {
		const runtime = buildHandlerRuntime({
			db: undefined as never, configStore: untouchable('configStore'), queue: untouchable('queue'),
			indexer: { addRepo: async () => {} } as never,
			startedAt: 0, shutdown: () => { throw new Error('shutdown called'); }, attachedClients: () => [], understandingService: () => undefined,
			buildDefaultsWriter: async () => {},
			...(preview !== undefined ? { conversionPreview: preview } : {}),
		});
		return await runtime.rpcHandlers['repo.add']!({ path: repo }) as { ok: boolean; conversion: unknown };
	} finally {
		await closeGraphStore();
		if (previous === undefined) delete process.env['INSRC_REPO_CONFIG']; else process.env['INSRC_REPO_CONFIG'] = previous;
		rmSync(dir, { recursive: true, force: true });
	}
}

test('repo-add-conversion.test.ts: a current repository is not-needed without running the preview', async () => {
	const repo = mkdtempSync(join(tmpdir(), 'insrc-rac-current-'));
	try {
		mkdirSync(join(repo, '.insrc', 'artifacts'), { recursive: true });
		writeFileSync(join(repo, '.insrc', 'artifacts', 'DEF-0000000000000000.json'), '{}');
		writeRepoSchema(repo, { version: 2, convertedAt: '2026-12-28T00:00:00.000Z' });
		const preview: Preview = async () => { throw new Error('the preview must not run'); };
		assert.deepEqual(await classifyConversion(repo, preview), { schema: 'current', conversion: 'not-needed' });
		const added = await repoAdd(repo, preview);
		assert.equal(added.ok, true);
		assert.deepEqual(added.conversion, { schema: 'current', conversion: 'not-needed' });
	} finally { rmSync(repo, { recursive: true, force: true }); }
});

test('repo-add-conversion.test.ts: a repository with no workflow records is none, not-needed', async () => {
	const repo = mkdtempSync(join(tmpdir(), 'insrc-rac-none-'));
	try {
		const preview: Preview = async () => { throw new Error('the preview must not run'); };
		assert.deepEqual(await classifyConversion(repo, preview), { schema: 'none', conversion: 'not-needed' });
		mkdirSync(join(repo, '.insrc', 'artifacts'), { recursive: true });
		const before = listing(repo);
		const added = await repoAdd(repo, preview);
		assert.deepEqual(added.conversion, { schema: 'none', conversion: 'not-needed' });
		assert.deepEqual(listing(repo), before, 'registration writes no file, not even the marker');
	} finally { rmSync(repo, { recursive: true, force: true }); }
});

test('repo-add-conversion.test.ts: an older repository is offered with the preview\'s changes and git status is unchanged', async () => {
	const r = legacyRepo();
	try {
		const status = (): string => r.git('status', '--porcelain', '--untracked-files=all', '--ignored');
		const before = status();
		const added = await repoAdd(r.repo);
		assert.equal(added.ok, true);
		const c = added.conversion as { schema: string; conversion: string; changes?: number };
		assert.equal(c.schema, 'older');
		assert.equal(c.conversion, 'offered', JSON.stringify(c));
		assert.ok((c.changes ?? 0) > 0, 'the preview lists the changes it would make');
		assert.equal(status(), before, 'registration changed nothing in the repository');
	} finally { r.done(); }
});

test('repo-add-conversion.test.ts: an older repository with problems or a refusal is failed with failures, and registration still succeeds', async () => {
	// preview problems: one failure per problem, the path relative to the repository
	const r = legacyRepo();
	try {
		const problems: Preview = async repo => ({ problems: [{ file: join(repo, '.insrc', 'artifacts', 'LLD-x.json'), reason: 'has conflict markers' }], changes: [] }) as never;
		const added = await repoAdd(r.repo, problems);
		assert.equal(added.ok, true);
		assert.deepEqual(added.conversion, { schema: 'older', conversion: 'failed', failures: [{ path: '.insrc/artifacts/LLD-x.json', reason: 'has conflict markers' }] });

		// uncommitted changes: the real preview refuses, naming each path
		writeFileSync(join(r.repo, '.insrc', 'artifacts', 'NOTE-dirty.json'), '{}');
		const dirty = await repoAdd(r.repo) as { ok: boolean; conversion: { conversion: string; failures: { path: string; reason: string }[] } };
		assert.equal(dirty.ok, true);
		assert.equal(dirty.conversion.conversion, 'failed');
		assert.ok(dirty.conversion.failures.some(f => f.path === '.insrc/artifacts/NOTE-dirty.json' && /uncommitted changes/.test(f.reason)), JSON.stringify(dirty.conversion));
	} finally { r.done(); }

	// not a git repository: one failure naming the repository
	const plain = mkdtempSync(join(tmpdir(), 'insrc-rac-plain-'));
	try {
		mkdirSync(join(plain, '.insrc', 'artifacts'), { recursive: true });
		writeFileSync(join(plain, '.insrc', 'artifacts', 'DEF-0000000000000000.json'), '{}');
		const added = await repoAdd(plain) as { ok: boolean; conversion: { schema: string; conversion: string; failures: { path: string; reason: string }[] } };
		assert.equal(added.ok, true);
		assert.equal(added.conversion.conversion, 'failed');
		assert.equal(added.conversion.failures.length, 1);
		assert.equal(added.conversion.failures[0]?.path, '.');
		assert.match(added.conversion.failures[0]?.reason ?? '', /not a git repository/);
	} finally { rmSync(plain, { recursive: true, force: true }); }
});

test('repo-add-conversion.test.ts: a preview that throws is reported as failed, never thrown', async () => {
	const r = legacyRepo();
	try {
		const crash: Preview = async () => { throw new TypeError('preview crashed'); };
		const added = await repoAdd(r.repo, crash);
		assert.equal(added.ok, true);
		assert.deepEqual(added.conversion, { schema: 'older', conversion: 'failed', failures: [{ path: '.', reason: 'preview crashed' }] });

		// an unreadable marker cannot be classified: failed, naming the marker
		writeFileSync(join(r.repo, '.insrc', 'schema.json'), '{not json');
		const unreadable = await classifyConversion(r.repo, crash) as { conversion: string; failures: { path: string }[] };
		assert.equal(unreadable.conversion, 'failed');
		assert.equal(unreadable.failures[0]?.path, '.insrc/schema.json');
	} finally { r.done(); }
});


test('repo-add-conversion.test.ts: after repo.convert apply, repo.add reports current, not-needed', async () => {
	const r = legacyRepo();
	try {
		assert.equal(((await repoAdd(r.repo)).conversion as { conversion: string }).conversion, 'offered');
		const applied = await handleRepoConvert({ repo: r.repo, mode: 'apply' }, undefined, { deliveryReadsLifecycle: () => true });
		assert.ok(!('error' in applied), JSON.stringify(applied));
		assert.deepEqual((await repoAdd(r.repo)).conversion, { schema: 'current', conversion: 'not-needed' });
	} finally { r.done(); }
});

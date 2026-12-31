/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The repo.convert daemon method: a bare call previews and writes nothing; a missing repo or a bad mode says why.
 *
 * Run: npx tsx --test src/daemon/__tests__/repo-convert.test.ts
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { handleRepoConvert } from '../repo-convert.js';
import { H } from '../../workflow/tasks/__tests__/task-set-kit.js';
import { legacyRepo } from '../../workflow/convert/__tests__/legacy-repo.js';
import { artifactJsonPath } from '../../workflow/storage.js';

const listing = (dir: string): string[] => readdirSync(dir, { recursive: true }).map(String).sort();

test('repo-convert.test.ts: a bare repo.convert call runs a preview and writes nothing', async () => {
	const repo = mkdtempSync(join(tmpdir(), 'insrc-repo-convert-'));
	try {
		execFileSync('git', ['init', '-q'], { cwd: repo });
		const before = listing(repo);
		const bare = await handleRepoConvert({ repo }, undefined);
		assert.ok(!('error' in bare), JSON.stringify(bare));
		assert.equal('error' in bare ? undefined : bare.mode, 'preview');
		assert.equal('error' in bare ? undefined : bare.result, undefined, 'a preview applies nothing');
		assert.deepEqual(listing(repo), before, 'and writes nothing');

		assert.match(JSON.stringify(await handleRepoConvert({}, undefined)), /repo is required/);
		assert.match(JSON.stringify(await handleRepoConvert({ repo: join(repo, 'nope') }, undefined)), /not a repository directory/);
		assert.match(JSON.stringify(await handleRepoConvert({ repo, mode: 'dry' }, undefined)), /unknown mode dry/);
		assert.equal((await handleRepoConvert(undefined, repo) as { mode: string }).mode, 'preview', 'the daemon repo is the fallback');
	} finally { rmSync(repo, { recursive: true, force: true }); }
});

test('repo-convert.test.ts: a failed apply returns { error, failures } with paths relative to the repository', async () => {
	const r = legacyRepo();
	try {
		const breakDef = (step: string): void => {
			if (step !== 'story-history') return;
			const path = artifactJsonPath(r.repo, `DEF-${H}`);
			const json = JSON.parse(readFileSync(path, 'utf8')) as { meta: Record<string, unknown> };
			delete json.meta['lifecycle'];
			writeFileSync(path, JSON.stringify(json));
		};
		const out = await handleRepoConvert({ repo: r.repo, mode: 'apply' }, undefined, { deliveryReadsLifecycle: () => true, seams: { afterStep: breakDef } });
		assert.ok('error' in out, JSON.stringify(out));
		assert.match(out.error, /rolled back to the committed state/);
		assert.ok('failures' in out && out.failures !== undefined);
		assert.equal(out.failures.length, 1);
		assert.equal(out.failures[0]?.path, `.insrc/artifacts/DEF-${H}.json`);
		assert.ok((out.failures[0]?.reason ?? '').length > 0);
		assert.equal(existsSync(join(r.repo, '.insrc', 'schema.json')), false, 'no marker');
		assert.equal(r.git('status', '--porcelain', '--untracked-files=all', '--', '.insrc/artifacts', 'docs/epics').trim(), '');
	} finally { r.done(); }
});

test('repo-convert.test.ts: a failed apply leaves the whole repository clean, including the rule files the store adds', async () => {
	const r = legacyRepo();
	try {
		const attributes = join(r.repo, '.gitattributes');
		assert.equal(existsSync(attributes), false, 'the fixture has no .gitattributes');
		writeFileSync(join(r.repo, '.gitignore'), 'node_modules/\n');
		r.git('add', '.gitignore'); r.git('commit', '-q', '-m', 'ignore');
		const breakDef = (step: string): void => {
			if (step !== 'story-history') return;
			const path = artifactJsonPath(r.repo, `DEF-${H}`);
			const json = JSON.parse(readFileSync(path, 'utf8')) as { meta: Record<string, unknown> };
			delete json.meta['lifecycle'];
			writeFileSync(path, JSON.stringify(json));
		};
		const out = await handleRepoConvert({ repo: r.repo, mode: 'apply' }, undefined, { deliveryReadsLifecycle: () => true, seams: { afterStep: breakDef } });
		assert.ok('error' in out, JSON.stringify(out));
		assert.equal(r.git('status', '--porcelain', '--untracked-files=all').trim(), '', 'nothing changed or left anywhere in the repository');
		assert.equal(existsSync(attributes), false, 'the .gitattributes the store created is gone');
		assert.equal(readFileSync(join(r.repo, '.gitignore'), 'utf8'), 'node_modules/\n', '.gitignore is as it was');

		// a successful apply keeps the rules the converted repository needs
		const ok = await handleRepoConvert({ repo: r.repo, mode: 'apply' }, undefined, { deliveryReadsLifecycle: () => true });
		assert.ok(!('error' in ok), JSON.stringify(ok));
		assert.match(readFileSync(attributes, 'utf8'), /merge=union/);
		assert.match(readFileSync(join(r.repo, '.gitignore'), 'utf8'), /\.insrc\/journal\//);
	} finally { r.done(); }
});

test('repo-convert.test.ts: a preview reports needed, a repository with no record is current even with uncommitted documents, and a version-1 marker with no record is upgraded by apply', async () => {
	const repo = mkdtempSync(join(tmpdir(), 'insrc-repo-convert-marker-'));
	try {
		execFileSync('git', ['init', '-q'], { cwd: repo });
		// no marker and no record: current, nothing needed
		const fresh = await handleRepoConvert({ repo }, undefined);
		assert.equal('error' in fresh ? undefined : (fresh as { needed?: boolean }).needed, false);
		// still current with an uncommitted document: no refusal for uncommitted changes when there is nothing to convert
		execFileSync('mkdir', ['-p', join(repo, 'docs', 'epics')]);
		writeFileSync(join(repo, 'docs', 'epics', 'draft.md'), '# draft\n');
		const dirtyFresh = await handleRepoConvert({ repo }, undefined);
		assert.ok(!('error' in dirtyFresh), JSON.stringify(dirtyFresh));
		assert.equal((dirtyFresh as { plan: { changes: unknown[] } }).plan.changes.length, 0);
		assert.equal((dirtyFresh as { needed?: boolean }).needed, false);
		rmSync(join(repo, 'docs'), { recursive: true, force: true });
		// an unreadable entry (a broken .json link) is not hidden by the early answer: the planner reports it
		mkdirSync(join(repo, '.insrc', 'artifacts'), { recursive: true });
		symlinkSync(join(repo, 'nowhere.json'), join(repo, '.insrc', 'artifacts', 'DEF-0123456789abcdef.json'));
		execFileSync('git', ['add', '-A'], { cwd: repo });
		execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@localhost', 'commit', '-q', '-m', 'link'], { cwd: repo });
		const linked = await handleRepoConvert({ repo }, undefined);
		assert.ok(!('error' in linked), JSON.stringify(linked));
		assert.ok((linked as { plan: { problems: Array<{ file: string }> } }).plan.problems.some(p => p.file.endsWith('DEF-0123456789abcdef.json')), JSON.stringify(linked));
		execFileSync('git', ['rm', '-q', '-r', '.insrc'], { cwd: repo });
		execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@localhost', 'commit', '-q', '-m', 'unlink'], { cwd: repo });

		// a directory that is not a git repository and holds no record is current too: nothing to convert, no refusal
		const plain = mkdtempSync(join(tmpdir(), 'insrc-repo-convert-plain-'));
		try {
			const out = await handleRepoConvert({ repo: plain }, undefined);
			assert.ok(!('error' in out), JSON.stringify(out));
			assert.equal((out as { needed?: boolean }).needed, false);
			// an apply on it still refuses a non-git directory: only the preview answers early
			assert.match(JSON.stringify(await handleRepoConvert({ repo: plain, mode: 'apply' }, undefined)), /error/);
		} finally { rmSync(plain, { recursive: true, force: true }); }

		// an explicit version-1 marker and no record: no planned change, but the upgrade is still needed
		execFileSync('mkdir', ['-p', join(repo, '.insrc')]);
		writeFileSync(join(repo, '.insrc', 'schema.json'), JSON.stringify({ version: 1 }) + '\n');
		execFileSync('git', ['add', '-A'], { cwd: repo });
		execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@localhost', 'commit', '-q', '-m', 'v1'], { cwd: repo });
		const preview = await handleRepoConvert({ repo }, undefined);
		assert.ok(!('error' in preview), JSON.stringify(preview));
		assert.equal((preview as { plan: { changes: unknown[] } }).plan.changes.length, 0);
		assert.equal((preview as { needed?: boolean }).needed, true);

		// a marker-only apply still refuses uncommitted documents, so a rollback never touches them
		mkdirSync(join(repo, 'docs', 'epics'), { recursive: true });
		writeFileSync(join(repo, 'docs', 'epics', 'wip.md'), '# work in progress\n');
		const refused = await handleRepoConvert({ repo, mode: 'apply' }, undefined);
		assert.ok('error' in refused && /uncommitted changes/.test(refused.error), JSON.stringify(refused));
		assert.equal(readFileSync(join(repo, 'docs', 'epics', 'wip.md'), 'utf8'), '# work in progress\n');
		assert.equal((JSON.parse(readFileSync(join(repo, '.insrc', 'schema.json'), 'utf8')) as { version: number }).version, 1);
		rmSync(join(repo, 'docs'), { recursive: true, force: true });
		const applied = await handleRepoConvert({ repo, mode: 'apply' }, undefined);
		assert.ok(!('error' in applied), JSON.stringify(applied));
		assert.equal((JSON.parse(readFileSync(join(repo, '.insrc', 'schema.json'), 'utf8')) as { version: number }).version, 2);
		const after = await handleRepoConvert({ repo }, undefined);
		assert.equal((after as { needed?: boolean }).needed, false);
	} finally { rmSync(repo, { recursive: true, force: true }); }
});

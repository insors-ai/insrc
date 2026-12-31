/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * ISSUE-39b3f4d202bd854c: which directories the watcher actually holds a
 * system watch on. A directory the ignore rules leave out must have none --
 * whether it existed when watching began, appeared later, or became ignored
 * later -- and one that stops being ignored must get one.
 *
 * The watches are read from /proc/self/fdinfo, so these tests run on Linux.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createFileFilter } from '../file-filter.js';
import { Watcher, type FileEvent } from '../watcher.js';
import { CONFIG_CATEGORIES } from '../../config/paths.js';

const skip = process.platform !== 'linux' ? 'reads inotify watches from /proc' : false;

function watchedInodes(): Set<number> {
	const inodes = new Set<number>();
	for (const fd of readdirSync('/proc/self/fd')) {
		try {
			if (readlinkSync(`/proc/self/fd/${fd}`) !== 'anon_inode:inotify') continue;
			for (const m of readFileSync(`/proc/self/fdinfo/${fd}`, 'utf8').matchAll(/^inotify .*?ino:([0-9a-f]+)/gm)) {
				inodes.add(parseInt(m[1]!, 16));
			}
		} catch { /* the descriptor closed meanwhile */ }
	}
	return inodes;
}

const watched = (dir: string): boolean => watchedInodes().has(statSync(dir).ino);

async function waitFor(check: () => boolean, timeoutMs = 4000): Promise<void> {
	const start = Date.now();
	while (!check()) {
		if (Date.now() - start > timeoutMs) return;
		await new Promise(r => setTimeout(r, 50));
	}
}

const settle = (): Promise<void> => new Promise(r => setTimeout(r, 700));

/** A git repository with the given root .gitignore, its watcher and the events it reports. */
async function watching(gitignore: string, dirs: string[] = []): Promise<{ repo: string; watcher: Watcher; seen: FileEvent[]; done: () => Promise<void> }> {
	const repo = realpathSync(mkdtempSync(join(tmpdir(), 'insrc-watch-ignore-')));
	execFileSync('git', ['init', '-q'], { cwd: repo });
	writeFileSync(join(repo, '.gitignore'), gitignore, 'utf8');
	mkdirSync(join(repo, 'src'));
	for (const d of dirs) mkdirSync(join(repo, d), { recursive: true });
	const watcher = new Watcher();
	const seen: FileEvent[] = [];
	watcher.onEvents(events => seen.push(...events));
	await watcher.addRepo(repo, createFileFilter(repo));
	return { repo, watcher, seen, done: async () => { await watcher.close(); rmSync(repo, { recursive: true, force: true }); } };
}

const reported = (seen: FileEvent[], path: string): boolean => seen.some(e => e.path === path && e.type !== 'delete');

test('the config directory of a repository is watched only in its config folders, including one created later', { skip }, async () => {
	const repo = realpathSync(mkdtempSync(join(tmpdir(), 'insrc-watch-config-')));
	const base = join(repo, '.insrc');
	mkdirSync(join(base, 'tmp', 'a', 'b'), { recursive: true });
	mkdirSync(join(base, 'artifacts'), { recursive: true });
	mkdirSync(join(base, 'templates', 'tester'), { recursive: true });
	const watcher = new Watcher();
	const seen: FileEvent[] = [];
	watcher.onEvents(events => seen.push(...events));
	try {
		await watcher.addConfigDir(base, CONFIG_CATEGORIES);
		for (const d of ['tmp', 'tmp/a', 'tmp/a/b', 'artifacts']) assert.equal(watched(join(base, d)), false, `${d} is not watched`);
		assert.equal(watched(join(base, 'templates', 'tester')), true);

		mkdirSync(join(base, 'conventions'));
		mkdirSync(join(base, 'later-tmp'));
		await settle();
		writeFileSync(join(base, 'conventions', 'naming.md'), 'x', 'utf8');
		writeFileSync(join(base, 'templates', 'tester', 't.md'), 'x', 'utf8');
		await waitFor(() => reported(seen, join(base, 'conventions', 'naming.md')) && reported(seen, join(base, 'templates', 'tester', 't.md')));

		assert.ok(reported(seen, join(base, 'conventions', 'naming.md')), 'a folder created later is picked up');
		assert.ok(reported(seen, join(base, 'templates', 'tester', 't.md')));
		assert.equal(watched(join(base, 'later-tmp')), false);
	} finally {
		await watcher.close();
		rmSync(repo, { recursive: true, force: true });
	}
});

test('an ignored directory created after watching began gets no watch', { skip }, async () => {
	const w = await watching('node_modules/\nout/\n');
	try {
		mkdirSync(join(w.repo, 'node_modules'));
		mkdirSync(join(w.repo, 'src', 'out'));
		await settle();   // the watch is placed first, then dropped
		await waitFor(() => watched(join(w.repo, 'src')) && !watched(join(w.repo, 'node_modules')) && !watched(join(w.repo, 'src', 'out')));

		assert.equal(watched(join(w.repo, 'node_modules')), false);
		assert.equal(watched(join(w.repo, 'src', 'out')), false);
		assert.equal(watched(join(w.repo, 'src')), true);

		writeFileSync(join(w.repo, 'src', 'a.ts'), 'x', 'utf8');
		await waitFor(() => reported(w.seen, join(w.repo, 'src', 'a.ts')));
		assert.ok(reported(w.seen, join(w.repo, 'src', 'a.ts')), 'the rest of the repository is still watched');
	} finally {
		await w.done();
	}
});

test('an ignored directory created together with its new parent gets no watch', { skip }, async () => {
	const w = await watching('node_modules/\n');
	try {
		mkdirSync(join(w.repo, 'pkg', 'node_modules', 'dep'), { recursive: true });
		mkdirSync(join(w.repo, 'pkg', 'lib'));   // a subdirectory to watch: the new tree gets its own subscription
		writeFileSync(join(w.repo, 'pkg', 'index.ts'), 'x', 'utf8');
		await waitFor(() => reported(w.seen, join(w.repo, 'pkg', 'index.ts')));
		await settle();

		assert.equal(watched(join(w.repo, 'pkg', 'node_modules')), false);
		assert.equal(watched(join(w.repo, 'pkg')), true);
		writeFileSync(join(w.repo, 'pkg', 'later.ts'), 'x', 'utf8');
		await waitFor(() => reported(w.seen, join(w.repo, 'pkg', 'later.ts')));
		assert.ok(reported(w.seen, join(w.repo, 'pkg', 'later.ts')));
	} finally {
		await w.done();
	}
});

test('a directory that stops being ignored is watched, and edits in it are reported', { skip }, async () => {
	const w = await watching('a/\n', ['a/deep']);
	try {
		assert.equal(watched(join(w.repo, 'a')), false);
		writeFileSync(join(w.repo, '.gitignore'), '# none\n', 'utf8');
		await waitFor(() => watched(join(w.repo, 'a', 'deep')));
		assert.equal(watched(join(w.repo, 'a', 'deep')), true);

		writeFileSync(join(w.repo, 'a', 'deep', 'new.ts'), 'x', 'utf8');
		await waitFor(() => reported(w.seen, join(w.repo, 'a', 'deep', 'new.ts')));
		assert.ok(reported(w.seen, join(w.repo, 'a', 'deep', 'new.ts')));
	} finally {
		await w.done();
	}
});

test('a directory that becomes ignored loses its watches', { skip }, async () => {
	const w = await watching('# none\n', ['a/deep']);
	try {
		assert.equal(watched(join(w.repo, 'a', 'deep')), true);
		writeFileSync(join(w.repo, '.gitignore'), 'a/\n', 'utf8');
		await waitFor(() => watched(join(w.repo, 'src')) && !watched(join(w.repo, 'a')) && !watched(join(w.repo, 'a', 'deep')));

		assert.equal(watched(join(w.repo, 'a')), false);
		assert.equal(watched(join(w.repo, 'a', 'deep')), false);
		assert.equal(watched(join(w.repo, 'src')), true);
	} finally {
		await w.done();
	}
});

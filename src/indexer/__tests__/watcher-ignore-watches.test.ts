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
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { DbClient } from '../../db/client.js';
import { IndexQueue } from '../../daemon/queue.js';
import { createFileFilter } from '../file-filter.js';
import { IndexerService } from '../index.js';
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
async function watching(gitignore: string, dirs: string[] = [], prefix = 'insrc-watch-ignore-'): Promise<{ repo: string; watcher: Watcher; seen: FileEvent[]; done: () => Promise<void> }> {
	const repo = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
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

/** A repository watched the way the indexer watches it: its root, then its `.insrc` for config files. */
async function watchingConfig(gitignore: string): Promise<Awaited<ReturnType<typeof watching>> & { base: string }> {
	const w = await watching(gitignore);
	const base = join(w.repo, '.insrc');
	await w.watcher.addConfigDir(base, CONFIG_CATEGORIES);
	return { ...w, base };
}

test('config folders created after watching began are picked up, when the repository had no .insrc', { skip }, async () => {
	const w = await watchingConfig('.insrc/tmp/\n');
	try {
		mkdirSync(join(w.base, 'conventions'), { recursive: true });
		writeFileSync(join(w.base, 'conventions', 'naming.md'), 'x', 'utf8');
		mkdirSync(join(w.base, 'tmp', 'deep'), { recursive: true });
		await waitFor(() => reported(w.seen, join(w.base, 'conventions', 'naming.md')));
		assert.ok(reported(w.seen, join(w.base, 'conventions', 'naming.md')), 'a file written with the new folder');

		await settle();
		mkdirSync(join(w.base, 'feedback'));
		await settle();
		writeFileSync(join(w.base, 'feedback', 'review.md'), 'x', 'utf8');
		await waitFor(() => reported(w.seen, join(w.base, 'feedback', 'review.md')));
		assert.ok(reported(w.seen, join(w.base, 'feedback', 'review.md')), 'a feedback folder created later still');
		assert.equal(watched(join(w.base, 'tmp')), false);
		assert.equal(watched(join(w.base, 'tmp', 'deep')), false);
	} finally {
		await w.done();
	}
});

test('a .insrc that is removed and made again is watched again', { skip }, async () => {
	const w = await watchingConfig('# none\n');
	try {
		for (const name of ['first.md', 'second.md']) {
			mkdirSync(join(w.base, 'templates'), { recursive: true });
			await settle();
			writeFileSync(join(w.base, 'templates', name), 'x', 'utf8');
			await waitFor(() => reported(w.seen, join(w.base, 'templates', name)));
			assert.ok(reported(w.seen, join(w.base, 'templates', name)), name);
			rmSync(w.base, { recursive: true });
			await settle();
		}
	} finally {
		await w.done();
	}
});

test('config folders stay watched when the gitignore rules exclude them, or .insrc as a whole', { skip }, async () => {
	for (const rule of ['.insrc/feedback/\n', '.insrc/\n']) {
		const w = await watchingConfig(rule);
		try {
			mkdirSync(join(w.base, 'feedback'), { recursive: true });
			await settle();
			writeFileSync(join(w.base, 'feedback', 'review.md'), 'x', 'utf8');
			await waitFor(() => reported(w.seen, join(w.base, 'feedback', 'review.md')));
			assert.ok(reported(w.seen, join(w.base, 'feedback', 'review.md')), rule.trim());
			assert.equal(watched(join(w.base, 'feedback')), true);
		} finally {
			await w.done();
		}
	}
});

test('the indexer asks for the config folders of every repository, with or without a .insrc yet', async () => {
	const repo = realpathSync(mkdtempSync(join(tmpdir(), 'insrc-watch-wiring-')));
	const added = realpathSync(mkdtempSync(join(tmpdir(), 'insrc-watch-wiring-')));
	try {
		writeFileSync(join(repo, '.gitignore'), '# none\n', 'utf8');
		writeFileSync(join(added, '.gitignore'), '# none\n', 'utf8');
		const asked: Array<[string, readonly string[] | undefined]> = [];
		const watcher = { onEvents() {}, onFilterRefreshed() {}, async addRepo() {}, async removeRepo() {}, async syncIgnores() {}, async addConfigDir(dir: string, folders?: readonly string[]) { asked.push([dir, folders]); } } as unknown as Watcher;
		const queue = new IndexQueue();
		queue.enqueue = (() => {}) as typeof queue.enqueue;
		const svc = new IndexerService(null as unknown as DbClient, queue, watcher, {} as never, 600_000);
		await svc.start([{ path: repo, name: '', addedAt: '2026-11-01T00:00:00.000Z', status: 'pending' }]);
		await svc.addRepo(added);

		for (const dir of [repo, added]) {
			assert.deepEqual(asked.find(a => a[0] === join(dir, '.insrc'))?.[1], CONFIG_CATEGORIES, dir);
		}
	} finally {
		rmSync(repo, { recursive: true, force: true });
		rmSync(added, { recursive: true, force: true });
	}
});

/** Folder names holding characters the watcher library would read as a pattern, not as a name. */
const PATTERN_NAMES = ['[id]', '[...slug]', '{a}', '(x|y)', '@(y)', '!z', 'st*r', 'q?', '$id.[x]', 'c^d+(e)', 'back\\[s]'];

test('an ignored directory gets no watch when its path holds pattern characters, the repository path included', { skip }, async () => {
	const ignored = PATTERN_NAMES.map(n => join('src', n, 'node_modules'));
	const w = await watching('node_modules/\n', ['node_modules/dep', ...ignored.map(d => join(d, 'dep'))], 'insrc-watch-[x]-{y}-');
	try {
		for (const d of ['node_modules', ...ignored]) {
			assert.equal(watched(join(w.repo, d)), false, `${d} is not watched`);
			assert.equal(watched(join(w.repo, d, '..')), true, `the parent of ${d} is watched`);
		}

		const later = join(w.repo, 'src', '[later]', 'node_modules');
		mkdirSync(join(later, 'dep'), { recursive: true });
		await settle();
		await waitFor(() => !watched(later));
		assert.equal(watched(later), false, 'one created after watching began');
		writeFileSync(join(w.repo, 'src', '[later]', 'page.ts'), 'x', 'utf8');
		await waitFor(() => reported(w.seen, join(w.repo, 'src', '[later]', 'page.ts')));
		assert.ok(reported(w.seen, join(w.repo, 'src', '[later]', 'page.ts')), 'its sibling is still watched');
	} finally {
		await w.done();
	}
});

test('a .insrc nested inside a directory added later is watched like any other', { skip }, async () => {
	const w = await watching('# none\n');
	try {
		const nested = join(w.repo, 'pkg', '.insrc');
		mkdirSync(join(nested, 'sub'), { recursive: true });
		await settle();
		writeFileSync(join(nested, 'a.ts'), 'x', 'utf8');
		await waitFor(() => reported(w.seen, join(nested, 'a.ts')));
		assert.ok(reported(w.seen, join(nested, 'a.ts')), 'a file in it is reported');
	} finally {
		await w.done();
	}
});

/** A folder with its own ignore rules, one level down too, and files on both sides of them. */
function fillWithOwnRules(lib: string): void {
	mkdirSync(join(lib, 'out', 'deep'), { recursive: true });
	mkdirSync(join(lib, 'pkg', 'gen', 'deep'), { recursive: true });
	writeFileSync(join(lib, '.gitignore'), 'out/\n', 'utf8');
	writeFileSync(join(lib, 'pkg', '.gitignore'), 'gen/\n', 'utf8');
	writeFileSync(join(lib, 'out', 'deep', 'built.ts'), 'x', 'utf8');
	writeFileSync(join(lib, 'pkg', 'gen', 'deep', 'made.ts'), 'x', 'utf8');
	writeFileSync(join(lib, 'pkg', 'kept.ts'), 'x', 'utf8');
}

async function assertOwnRulesApplied(w: Awaited<ReturnType<typeof watching>>, lib: string): Promise<void> {
	const ignored = [join(lib, 'out'), join(lib, 'pkg', 'gen')];
	await settle();
	await waitFor(() => ignored.every(d => !watched(d)) && watched(join(lib, 'pkg')));
	for (const d of ignored) assert.equal(watched(d), false, `${d} is not watched`);
	assert.equal(watched(join(lib, 'pkg')), true);
	assert.ok(reported(w.seen, join(lib, 'pkg', 'kept.ts')), 'a file the rules keep is reported');
	for (const file of [join(lib, 'out', 'deep', 'built.ts'), join(lib, 'pkg', 'gen', 'deep', 'made.ts')]) {
		assert.equal(reported(w.seen, file), false, `${file} is not reported`);
	}
}

for (const [how, rules] of [['moved in', '# none\n'], ['moved into a repository that ignores dotfiles', '.*\n']] as const) {
	test(`a folder ${how} is judged by the ignore files it brings`, { skip }, async () => {
		const w = await watching(rules);
		const outside = realpathSync(mkdtempSync(join(tmpdir(), 'insrc-watch-outside-')));
		try {
			fillWithOwnRules(join(outside, 'lib'));
			renameSync(join(outside, 'lib'), join(w.repo, 'lib'));
			await assertOwnRulesApplied(w, join(w.repo, 'lib'));
		} finally {
			await w.done();
			rmSync(outside, { recursive: true, force: true });
		}
	});
}

test('a folder written in place with its own ignore files is judged by them', { skip }, async () => {
	for (let round = 0; round < 3; round++) {
		const w = await watching('# none\n');
		try {
			fillWithOwnRules(join(w.repo, 'lib'));
			await assertOwnRulesApplied(w, join(w.repo, 'lib'));
		} finally {
			await w.done();
		}
	}
});

for (const how of ['written', 'moved in'] as const) test(`a folder ${how} while the watches are being remade is judged by its ignore files`, { skip }, async () => {
	let arrive: (() => void) | undefined;
	class Arriving extends Watcher {
		protected override subscribe(...args: Parameters<Watcher['subscribe']>): ReturnType<Watcher['subscribe']> {
			arrive?.();
			arrive = undefined;
			return super.subscribe(...args);
		}
	}
	const repo = realpathSync(mkdtempSync(join(tmpdir(), 'insrc-watch-gap-')));
	execFileSync('git', ['init', '-q'], { cwd: repo });
	writeFileSync(join(repo, '.gitignore'), '# none\n', 'utf8');
	const outside = realpathSync(mkdtempSync(join(tmpdir(), 'insrc-watch-outside-')));
	if (how === 'moved in') fillWithOwnRules(join(outside, 'lib'));
	const watcher = new Arriving();
	const seen: FileEvent[] = [];
	watcher.onEvents(events => seen.push(...events));
	try {
		await watcher.addRepo(repo, createFileFilter(repo));
		// Nothing is subscribed at this point of a resubscription: no event will name the new files.
		arrive = how === 'written'
			? () => fillWithOwnRules(join(repo, 'lib'))
			: () => renameSync(join(outside, 'lib'), join(repo, 'lib'));
		writeFileSync(join(repo, '.gitignore'), 'unused/\n', 'utf8');
		mkdirSync(join(repo, 'unused'));
		await assertOwnRulesApplied({ repo, watcher, seen, done: async () => {} }, join(repo, 'lib'));
	} finally {
		await watcher.close();
		rmSync(repo, { recursive: true, force: true });
		rmSync(outside, { recursive: true, force: true });
	}
});

/** A watcher that lets a test act at the moment a watch is about to be placed: what to ignore is already decided. */
class Placing extends Watcher {
	roots: string[] = [];
	before: ((root: string) => void) | undefined;
	protected override subscribe(...args: Parameters<Watcher['subscribe']>): ReturnType<Watcher['subscribe']> {
		this.roots.push(args[0]);
		this.before?.(args[0]);
		return super.subscribe(...args);
	}
}

async function placing(run: (repo: string, watcher: Placing) => Promise<void>): Promise<void> {
	const repo = realpathSync(mkdtempSync(join(tmpdir(), 'insrc-watch-placing-')));
	execFileSync('git', ['init', '-q'], { cwd: repo });
	writeFileSync(join(repo, '.gitignore'), 'node_modules/\n', 'utf8');
	const watcher = new Placing();
	try {
		await run(repo, watcher);
	} finally {
		await watcher.close();
		rmSync(repo, { recursive: true, force: true });
	}
}

/** Makes an ignored folder, once, when the watch on `root` is about to be placed. */
const createIgnoredWhilePlacing = (watcher: Placing, root: string, folder: string): void => {
	watcher.before = placed => {
		if (placed !== root) return;
		watcher.before = undefined;
		mkdirSync(join(folder, 'dep'), { recursive: true });
	};
};

async function assertLosesItsWatch(folder: string): Promise<void> {
	await settle();
	await waitFor(() => !watched(folder) && watched(join(folder, '..')));
	assert.equal(watched(folder), false, `${folder} is not watched`);
	assert.equal(watched(join(folder, '..')), true);
}

test('an ignored folder created while a repository is first being watched gets no watch', { skip }, () => placing(async (repo, watcher) => {
	const filter = createFileFilter(repo);
	createIgnoredWhilePlacing(watcher, repo, join(repo, 'node_modules'));
	await watcher.addRepo(repo, filter);
	await assertLosesItsWatch(join(repo, 'node_modules'));
}));

test('an ignored folder created while the watches are being remade gets no watch', { skip }, () => placing(async (repo, watcher) => {
	await watcher.addRepo(repo, createFileFilter(repo));
	createIgnoredWhilePlacing(watcher, repo, join(repo, 'node_modules'));
	mkdirSync(join(repo, 'unused'));
	writeFileSync(join(repo, '.gitignore'), 'node_modules/\nunused/\n', 'utf8');
	await assertLosesItsWatch(join(repo, 'node_modules'));
}));

test('an ignored folder created while a new folder is being watched gets no watch', { skip }, () => placing(async (repo, watcher) => {
	await watcher.addRepo(repo, createFileFilter(repo));
	const lib = join(repo, 'lib');
	const folder = join(lib, 'sub', 'pkg', 'node_modules');
	createIgnoredWhilePlacing(watcher, repo, folder);
	mkdirSync(join(lib, 'sub', 'pkg'), { recursive: true });
	await assertLosesItsWatch(folder);
}));

test('the watches of a repository where nothing moved are placed once', { skip }, () => placing(async (repo, watcher) => {
	for (const dir of ['node_modules/dep', 'src/deep', '.insrc/tmp/a', 'nested/.git']) mkdirSync(join(repo, dir), { recursive: true });
	await watcher.addRepo(repo, createFileFilter(repo));
	await settle();
	assert.deepEqual(watcher.roots, [repo]);
}));

test('a folder that brings its own ignore files as a repository is first being watched is judged by them', { skip }, () => placing(async (repo, watcher) => {
	const filter = createFileFilter(repo);
	const seen: FileEvent[] = [];
	watcher.onEvents(events => seen.push(...events));
	watcher.before = () => { watcher.before = undefined; fillWithOwnRules(join(repo, 'lib')); };
	await watcher.addRepo(repo, filter);
	await assertOwnRulesApplied({ repo, watcher, seen, done: async () => {} }, join(repo, 'lib'));
}));

for (const file of ['.gitignore', '.git/info/exclude']) {
	test(`a folder that ${file} comes to exclude as a repository is first being watched gets no watch`, { skip }, () => placing(async (repo, watcher) => {
		mkdirSync(join(repo, 'gen', 'deep'), { recursive: true });
		const filter = createFileFilter(repo);
		watcher.before = () => { watcher.before = undefined; writeFileSync(join(repo, file), 'gen/\n', 'utf8'); };
		await watcher.addRepo(repo, filter);
		await assertLosesItsWatch(join(repo, 'gen'));
	}));
}

test('a folder that stops being excluded as a repository is first being watched gets a watch', { skip }, () => placing(async (repo, watcher) => {
	writeFileSync(join(repo, '.gitignore'), 'gen/\n', 'utf8');
	mkdirSync(join(repo, 'gen', 'deep'), { recursive: true });
	const filter = createFileFilter(repo);
	const seen: FileEvent[] = [];
	watcher.onEvents(events => seen.push(...events));
	watcher.before = () => { watcher.before = undefined; writeFileSync(join(repo, '.gitignore'), '# none\n', 'utf8'); };
	await watcher.addRepo(repo, filter);
	await settle();
	await waitFor(() => watched(join(repo, 'gen', 'deep')));
	assert.equal(watched(join(repo, 'gen', 'deep')), true);
	writeFileSync(join(repo, 'gen', 'deep', 'later.ts'), 'x', 'utf8');
	await waitFor(() => reported(seen, join(repo, 'gen', 'deep', 'later.ts')));
	assert.ok(reported(seen, join(repo, 'gen', 'deep', 'later.ts')));
}));

/** A folder with a kept file two levels down and an ignored folder beside it. */
function fillWithDependencies(dir: string): void {
	mkdirSync(join(dir, 'node_modules', 'dep'), { recursive: true });
	mkdirSync(join(dir, 'keep', 'sub'), { recursive: true });
	writeFileSync(join(dir, 'keep', 'sub', 'kept.ts'), 'x', 'utf8');
}

async function assertStillWatched(w: Awaited<ReturnType<typeof watching>>, dir: string): Promise<void> {
	await settle();
	const kept = join(dir, 'keep', 'sub', 'kept.ts');
	w.seen.length = 0;
	appendFileSync(kept, 'y', 'utf8');
	await waitFor(() => reported(w.seen, kept));
	assert.ok(reported(w.seen, kept), 'a later edit is reported');
	assert.equal(watched(join(dir, 'node_modules')), false);
}

test('a folder removed and made again at the same path is still watched', { skip }, async () => {
	const w = await watching('node_modules/\n');
	try {
		const dir = join(w.repo, 'start');
		for (const round of ['first', 'again']) {
			fillWithDependencies(dir);
			await assertStillWatched(w, dir);
			if (round === 'first') {
				rmSync(dir, { recursive: true });
				await settle();
			}
		}
	} finally {
		await w.done();
	}
});

test('a folder renamed and renamed back is still watched', { skip }, async () => {
	for (let round = 0; round < 5; round++) {
		const w = await watching('node_modules/\n');
		try {
			const [start, other] = [join(w.repo, 'start'), join(w.repo, 'renamed')];
			fillWithDependencies(start);
			await assertStillWatched(w, start);
			renameSync(start, other);
			await assertStillWatched(w, other);
			renameSync(other, start);
			await assertStillWatched(w, start);
		} finally {
			await w.done();
		}
	}
});

test('the ignore file of a folder whose name holds pattern characters keeps its folders unwatched', { skip }, async () => {
	const w = await watching('# none\n');
	try {
		for (const name of ['[id]', '[...slug]']) mkdirSync(join(w.repo, 'app', name, 'out', 'deep'), { recursive: true });
		await settle();
		for (const name of ['[id]', '[...slug]']) writeFileSync(join(w.repo, 'app', name, '.gitignore'), '/out/\n', 'utf8');
		await settle();
		for (const name of ['[id]', '[...slug]']) {
			const out = join(w.repo, 'app', name, 'out');
			await waitFor(() => !watched(out));
			assert.equal(watched(out), false, `${out} is not watched`);
			assert.equal(watched(join(w.repo, 'app', name)), true);
		}
	} finally {
		await w.done();
	}
});

test('a folder replaced by another of the same name stays watched and its edits are reported', { skip }, async () => {
	const w = await watching('# none\n', ['lib/sub']);
	const outside = realpathSync(mkdtempSync(join(tmpdir(), 'insrc-watch-outside-')));
	try {
		mkdirSync(join(outside, 'lib', 'sub'), { recursive: true });
		rmSync(join(w.repo, 'lib'), { recursive: true });
		renameSync(join(outside, 'lib'), join(w.repo, 'lib'));
		const sub = join(w.repo, 'lib', 'sub');
		await settle();
		await waitFor(() => watched(sub));
		assert.equal(watched(sub), true, 'the new folder under the old name is watched');
		writeFileSync(join(sub, 'a.ts'), 'x', 'utf8');
		await waitFor(() => reported(w.seen, join(sub, 'a.ts')));
		assert.ok(reported(w.seen, join(sub, 'a.ts')));
	} finally {
		await w.done();
		rmSync(outside, { recursive: true, force: true });
	}
});

test('an ignored folder that takes the place of a file gets no watch', { skip }, async () => {
	const w = await watching('out/\n', ['lib']);
	try {
		const out = join(w.repo, 'lib', 'out');
		writeFileSync(out, 'x', 'utf8');
		await settle();
		// Removed and made again at once: the library reports the pair as an update.
		rmSync(out);
		mkdirSync(join(out, 'deep'), { recursive: true });
		await settle();
		await waitFor(() => !watched(out));
		assert.equal(watched(out), false);
		assert.equal(watched(join(w.repo, 'lib')), true);
	} finally {
		await w.done();
	}
});

// A second repository is watched, as in the daemon: while any other root is, the library does not release a
// moved folder's own watch. With one root it releases everything, which would hide that.
test('a folder moved into an ignored place, or out of the repository, loses the watches below it', { skip }, async () => {
	const w = await watching('ign/\n', ['ign', 'one/sub', 'two/sub']);
	const other = realpathSync(mkdtempSync(join(tmpdir(), 'insrc-watch-other-')));
	const outside = realpathSync(mkdtempSync(join(tmpdir(), 'insrc-watch-outside-')));
	try {
		execFileSync('git', ['init', '-q'], { cwd: other });
		await w.watcher.addRepo(other, createFileFilter(other));
		const ignored = join(w.repo, 'ign', 'one');
		const gone = join(outside, 'two');
		renameSync(join(w.repo, 'one'), ignored);
		renameSync(join(w.repo, 'two'), gone);
		await settle();
		const below = [join(ignored, 'sub'), join(gone, 'sub')];
		await waitFor(() => below.every(d => !watched(d)));
		for (const d of below) assert.equal(watched(d), false, `${d} is not watched`);
		// The moved folder's own watch goes with the folder.
		const held = [ignored, gone].map(d => statSync(d).ino);
		rmSync(ignored, { recursive: true });
		rmSync(gone, { recursive: true });
		await waitFor(() => held.every(ino => !watchedInodes().has(ino)));
		for (const ino of held) assert.equal(watchedInodes().has(ino), false);
	} finally {
		await w.done();
		rmSync(other, { recursive: true, force: true });
		rmSync(outside, { recursive: true, force: true });
	}
});

test('a folder that goes asks for the clean-up pass; a new ignored folder does not', { skip }, async () => {
	const w = await watching('node_modules/\n', ['lib']);
	let asked = 0;
	w.watcher.onFilterRefreshed(() => asked++);
	try {
		mkdirSync(join(w.repo, 'node_modules', 'dep'), { recursive: true });
		await settle();
		assert.equal(asked, 0, 'nothing left the index');
		rmSync(join(w.repo, 'lib'), { recursive: true });
		await waitFor(() => asked > 0);
		assert.ok(asked > 0);
	} finally {
		await w.done();
	}
});

/** A watcher whose watches can be made to fail, as they do at the system's limit. */
class Failing extends Watcher {
	calls = 0;
	fails: (ignored: readonly string[]) => boolean = () => false;
	constructor() {
		super();
		this.retryMs = 500;
	}
	protected override subscribe(...args: Parameters<Watcher['subscribe']>): ReturnType<Watcher['subscribe']> {
		this.calls++;
		if (this.fails(args[2])) return Promise.reject(new Error('inotify_add_watch failed: No space left on device'));
		return super.subscribe(...args);
	}
}

async function failing(run: (repo: string, watcher: Failing, seen: FileEvent[]) => Promise<void>): Promise<void> {
	const repo = realpathSync(mkdtempSync(join(tmpdir(), 'insrc-watch-failing-')));
	execFileSync('git', ['init', '-q'], { cwd: repo });
	writeFileSync(join(repo, '.gitignore'), '# none\n', 'utf8');
	writeFileSync(join(repo, 'a.ts'), 'x', 'utf8');
	const watcher = new Failing();
	const seen: FileEvent[] = [];
	watcher.onEvents(events => seen.push(...events));
	try {
		await watcher.addRepo(repo, createFileFilter(repo));
		await settle();
		await run(repo, watcher, seen);
	} finally {
		await watcher.close();
		rmSync(repo, { recursive: true, force: true });
	}
}

test('a re-watch that fails is tried again, and what changed meanwhile is reported', { skip }, () => failing(async (repo, watcher, seen) => {
	watcher.fails = () => true;
	mkdirSync(join(repo, 'lib'));
	await settle();
	seen.length = 0;
	writeFileSync(join(repo, 'during.ts'), 'x', 'utf8');
	appendFileSync(join(repo, 'a.ts'), 'y');
	await settle();
	assert.deepEqual(seen, [], 'nothing is watched meanwhile');
	watcher.fails = () => false;
	await waitFor(() => reported(seen, join(repo, 'during.ts')) && reported(seen, join(repo, 'a.ts')));
	assert.ok(reported(seen, join(repo, 'during.ts')), 'a file made while unwatched');
	assert.ok(reported(seen, join(repo, 'a.ts')), 'a file edited while unwatched');
	assert.equal(watched(join(repo, 'lib')), true);
}));

test('a re-watch that fails only with the new ignore list keeps the repository watched, without looping', { skip }, () => failing(async (repo, watcher, seen) => {
	watcher.fails = ignored => ignored.some(p => p.endsWith('gen'));
	mkdirSync(join(repo, 'gen'));
	writeFileSync(join(repo, '.gitignore'), 'gen/\n', 'utf8');
	await settle();
	const calls = watcher.calls;
	await settle();
	await settle();
	assert.ok(watcher.calls - calls <= 6, `tried again at the retry interval only, not at once: ${watcher.calls - calls} calls`);
	appendFileSync(join(repo, 'a.ts'), 'y');
	await waitFor(() => reported(seen, join(repo, 'a.ts')));
	assert.ok(reported(seen, join(repo, 'a.ts')));
}));

/** A repository with a config subfolder two levels deep, its config folders watched. */
async function configured(run: (repo: string, templates: string, seen: FileEvent[]) => Promise<void>): Promise<void> {
	const w = await watching('node_modules/\n', ['node_modules', '.insrc/templates/a/b', '.insrc/tmp']);
	try {
		await w.watcher.addConfigDir(join(w.repo, '.insrc'), CONFIG_CATEGORIES);
		await settle();
		await run(w.repo, join(w.repo, '.insrc', 'templates'), w.seen);
	} finally {
		await w.done();
	}
}

async function assertEditReported(seen: FileEvent[], file: string): Promise<void> {
	writeFileSync(file, 'x', 'utf8');
	await waitFor(() => reported(seen, file));
	seen.length = 0;
	appendFileSync(file, 'y');
	await waitFor(() => reported(seen, file));
	assert.ok(reported(seen, file), `an edit of ${file} is reported`);
}

test('a config subfolder replaced by another of the same name stays watched and its edits are reported', { skip }, () => configured(async (repo, templates, seen) => {
	const made = join(repo, '.insrc', 'tmp', 'made');
	mkdirSync(join(made, 'b'), { recursive: true });
	rmSync(join(templates, 'a'), { recursive: true });
	renameSync(made, join(templates, 'a'));
	const b = join(templates, 'a', 'b');
	await settle();
	await waitFor(() => watched(b));
	assert.equal(watched(b), true);
	await assertEditReported(seen, join(b, 'n.md'));
}));

for (const where of ['.insrc/tmp', 'node_modules'] as const) {
	test(`a config subfolder moved into ${where} loses the watches below it`, { skip }, () => configured(async (repo, templates) => {
		const moved = join(repo, ...where.split('/'), 'a');
		renameSync(join(templates, 'a'), moved);
		await settle();
		await waitFor(() => !watched(join(moved, 'b')));
		assert.equal(watched(join(moved, 'b')), false);
		assert.equal(watched(templates), true);
	}));
}

test('a config folder moved away and back is watched to its full depth', { skip }, () => configured(async (repo, templates, seen) => {
	const away = join(repo, '.insrc', 'tmp', 't');
	renameSync(templates, away);
	await settle();
	renameSync(away, templates);
	await settle();
	const b = join(templates, 'a', 'b');
	await waitFor(() => watched(b));
	assert.equal(watched(b), true);
	await assertEditReported(seen, join(b, 'n.md'));
}));

test('a .git folder moved into a config folder is watched like any other there', { skip }, () => configured(async (repo, templates, seen) => {
	const made = join(repo, '.insrc', 'tmp', '.git');
	mkdirSync(join(made, 'deep'), { recursive: true });
	renameSync(made, join(templates, '.git'));
	const deep = join(templates, '.git', 'deep');
	await settle();
	await waitFor(() => watched(deep));
	assert.equal(watched(deep), true);
	await assertEditReported(seen, join(deep, 'n.md'));
}));

const deleted = (seen: FileEvent[], path: string): boolean => seen.some(e => e.path === path && e.type === 'delete');

test('a config file deleted while the watches are being remade is reported as deleted', { skip }, () => placing(async (repo, watcher) => {
	const templates = join(repo, '.insrc', 'templates');
	const doomed = join(templates, 'top.md');
	mkdirSync(templates, { recursive: true });
	writeFileSync(doomed, 'x', 'utf8');
	const seen: FileEvent[] = [];
	watcher.onEvents(events => seen.push(...events));
	await watcher.addRepo(repo, createFileFilter(repo));
	await watcher.addConfigDir(join(repo, '.insrc'), CONFIG_CATEGORIES);
	await settle();
	// Nothing is watched at this point of the re-watch: no event will name the file.
	watcher.before = placed => {
		if (placed !== join(repo, '.insrc')) return;
		watcher.before = undefined;
		rmSync(doomed);
	};
	mkdirSync(join(templates, 'new'));
	await waitFor(() => deleted(seen, doomed));
	assert.ok(deleted(seen, doomed));
}));

test('config files that leave with their folder are reported as deleted', { skip }, () => configured(async (repo, templates, seen) => {
	const file = join(templates, 'a', 'b', 'in.md');
	await assertEditReported(seen, file);
	seen.length = 0;
	const outside = realpathSync(mkdtempSync(join(tmpdir(), 'insrc-watch-outside-')));
	try {
		renameSync(join(templates, 'a'), join(outside, 'a'));
		await waitFor(() => deleted(seen, file));
		assert.ok(deleted(seen, file));
	} finally {
		rmSync(outside, { recursive: true, force: true });
	}
}));

for (const [how, go] of [
	['moved out of the repository', (insrc: string, outside: string) => renameSync(insrc, join(outside, 'gone'))],
	['renamed', (insrc: string) => renameSync(insrc, `${insrc}-old`)],
	['swapped for another', (insrc: string, outside: string) => {
		renameSync(insrc, join(outside, 'gone'));
		mkdirSync(join(insrc, 'templates'), { recursive: true });
		writeFileSync(join(insrc, 'templates', 'other.md'), 'x', 'utf8');
	}],
] as const) {
	test(`config files whose .insrc is ${how} are reported as deleted`, { skip }, () => configured(async (repo, templates, seen) => {
		const files = [join(templates, 'top.md'), join(templates, 'a', 'b', 'in.md')];
		for (const file of files) await assertEditReported(seen, file);
		seen.length = 0;
		const outside = realpathSync(mkdtempSync(join(tmpdir(), 'insrc-watch-outside-')));
		try {
			go(join(repo, '.insrc'), outside);
			await waitFor(() => files.every(file => deleted(seen, file)));
			for (const file of files) assert.ok(deleted(seen, file), file);
		} finally {
			rmSync(outside, { recursive: true, force: true });
		}
	}));
}

test('of .git only itself and .git/info are watched, and an edit to info/exclude is still noticed', { skip }, async () => {
	const { repo, done } = await watching('', ['gen']);
	try {
		const git = (...args: string[]): void => { execFileSync('git', ['-c', 'user.email=a@b', '-c', 'user.name=a', ...args], { cwd: repo }); };
		writeFileSync(join(repo, 'src', 'a.ts'), 'x', 'utf8');
		git('add', '.');
		git('commit', '-qm', 'one');
		git('checkout', '-qb', 'feature/x/y');
		await settle();
		mkdirSync(join(repo, '.git', 'info', 'made', 'later'), { recursive: true });
		// Names that only start like the two that matter.
		mkdirSync(join(repo, '.git', 'info-backup'));
		mkdirSync(join(repo, '.git', 'info', 'exclude-cache'));
		await settle();
		const inside = (dir: string): string[] => readdirSync(dir, { withFileTypes: true })
			.filter(e => e.isDirectory()).flatMap(e => [join(dir, e.name), ...inside(join(dir, e.name))]);
		const dotGit = join(repo, '.git');
		assert.ok(inside(dotGit).length > 5, 'git made folders to leave unwatched');
		assert.deepEqual([dotGit, ...inside(dotGit)].filter(watched).sort(), [dotGit, join(dotGit, 'info')]);

		assert.ok(watched(join(repo, 'gen')));
		writeFileSync(join(dotGit, 'info', 'exclude'), 'gen/\n', 'utf8');
		await waitFor(() => !watched(join(repo, 'gen')));
		assert.ok(!watched(join(repo, 'gen')));
	} finally {
		await done();
	}
});

test('an ignored folder gets no watch when its parent mixes quotes or backslashes with pattern characters', { skip }, async () => {
	const names = ['"[id]"', 'x["]', 'a\\b[c]', '\\\\[d]'];
	const { repo, done } = await watching('node_modules/\n', names.map(name => join(name, 'node_modules', 'p')));
	try {
		for (const name of names) {
			assert.ok(watched(join(repo, name)), name);
			assert.ok(!watched(join(repo, name, 'node_modules')), name);
		}
	} finally {
		await done();
	}
});

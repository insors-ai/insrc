/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * ISSUE-39b3f4d202bd854c: folders are made, moved, swapped and removed at random, and after each round the
 * watches must match git's ignore rules: every kept folder watched, no ignored or departed folder watched,
 * and edits reported. One thing is allowed, because the watcher library never releases it while another root
 * is watched (a second repository is, as in the daemon): the watch of a folder that was itself moved. The seeds are fixed; for a longer run set INSRC_WATCH_RANDOM_SEEDS=1,2,3 and
 * INSRC_WATCH_RANDOM_ROUNDS=200. The watches are read from /proc, so this runs on Linux.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';

import { createFileFilter } from '../file-filter.js';
import { Watcher } from '../watcher.js';

const skip = process.platform !== 'linux' ? 'reads inotify watches from /proc' : false;
const SEEDS = (process.env['INSRC_WATCH_RANDOM_SEEDS'] ?? '101,404').split(',').map(Number);
const ROUNDS = Number(process.env['INSRC_WATCH_RANDOM_ROUNDS'] ?? 25);

const NAMES = ['a', 'b', 'c', 'keep', 'ign', 'out', '[id]'];
const wait = (ms: number): Promise<void> => new Promise(r => setTimeout(r, ms));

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

function walk(dir: string, dirs: string[], files: string[], withGit = false): void {
	for (const e of readdirSync(dir, { withFileTypes: true })) {
		if (e.name === '.git' && !withGit) continue;
		const path = join(dir, e.name);
		if (e.isDirectory()) { dirs.push(path); walk(path, dirs, files, withGit); }
		else files.push(path);
	}
}

/** One seeded run: a repository, its watcher and the random changes made to it. */
class Run {
	readonly history: string[] = [];
	private readonly repo = realpathSync(mkdtempSync(join(tmpdir(), 'insrc-watch-random-')));
	private readonly outside = realpathSync(mkdtempSync(join(tmpdir(), 'insrc-watch-random-out-')));
	private readonly watcher = new Watcher();
	private readonly other = realpathSync(mkdtempSync(join(tmpdir(), 'insrc-watch-random-other-')));
	private readonly seen = new Set<string>();
	/** Folders that were themselves moved: the library may keep their watch. */
	private readonly moved = new Set<number>();
	private serial = 0;

	constructor(private state: number) {}

	private random(n: number): number {
		this.state = (this.state * 48271) % 2147483647;
		return this.state % n;
	}

	private pick<T>(items: readonly T[]): T {
		return items[this.random(items.length)]!;
	}

	private all(): { dirs: string[]; files: string[] } {
		const dirs: string[] = [], files: string[] = [];
		walk(this.repo, dirs, files);
		return { dirs: dirs.sort(), files: files.sort() };
	}

	private tree(base: string, depth = 0): void {
		mkdirSync(base, { recursive: true });
		if (this.random(5) === 0) writeFileSync(join(base, '.gitignore'), 'out/\n');
		writeFileSync(join(base, 'f.ts'), 'x');
		if (depth < 2) for (let i = this.random(3); i > 0; i--) this.tree(join(base, this.pick(NAMES)), depth + 1);
	}

	private freeName(parent: string): string | undefined {
		for (let i = 0; i < 12; i++) {
			const path = join(parent, this.pick(NAMES));
			if (!existsSync(path)) return path;
		}
		return undefined;
	}

	private parent(): string {
		return this.pick([this.repo, ...this.all().dirs]);
	}

	private folder(): string | undefined {
		const { dirs } = this.all();
		return dirs.length === 0 ? undefined : this.pick(dirs);
	}

	/** A change that does not apply to the tree as it is does nothing. */
	private change(): void {
		const kind = this.pick(['make', 'make', 'make', 'remove', 'rename', 'rename', 'move in', 'move in', 'move out',
			'swap', 'file to folder', 'folder to file', 'new file', 'nested rules', 'root rules', 'touch']);
		const note = (what: string): void => { this.history.push(`${kind} ${what}`); };
		const rel = (path: string): string => relative(this.repo, path);
		if (kind === 'make' || kind === 'move in' || kind === 'new file') {
			const to = this.freeName(this.parent());
			if (to === undefined) return;
			if (kind === 'make') this.tree(to);
			else if (kind === 'new file') writeFileSync(to, 'x');
			else {
				const from = join(this.outside, `in${this.serial++}`);
				this.tree(from);
				renameSync(from, to);
			}
			note(rel(to));
		} else if (kind === 'file to folder') {
			const files = this.all().files.filter(f => !f.endsWith('.gitignore'));
			if (files.length === 0) return;
			const path = this.pick(files);
			rmSync(path);
			this.tree(path);
			note(rel(path));
		} else if (kind === 'root rules') {
			const body = this.pick(['ign/\n', 'ign/\nkeep/\n', 'ign/\nc/\n', 'ign/\n/b/\n']);
			writeFileSync(join(this.repo, '.gitignore'), body);
			note(JSON.stringify(body));
		} else {
			const dir = this.folder();
			if (dir === undefined) return;
			if (kind === 'remove') rmSync(dir, { recursive: true });
			else if (kind === 'move out') { this.moved.add(statSync(dir).ino); renameSync(dir, join(this.outside, `gone${this.serial++}`)); }
			else if (kind === 'folder to file') { rmSync(dir, { recursive: true }); writeFileSync(dir, 'x'); }
			else if (kind === 'touch') execFileSync('touch', [dir]);
			else if (kind === 'swap') {
				const from = join(this.outside, `swap${this.serial++}`);
				this.tree(from);
				rmSync(dir, { recursive: true });
				renameSync(from, dir);
			} else if (kind === 'nested rules') {
				const file = join(dir, '.gitignore');
				if (existsSync(file)) rmSync(file);
				else writeFileSync(file, this.pick(['out/\n', 'keep/\n', '*\n!*/\n']));
			} else {
				const to = this.freeName(this.parent());
				if (to === undefined || to.startsWith(dir + sep)) return;
				this.moved.add(statSync(dir).ino);
				renameSync(dir, to);
				note(`${rel(dir)} -> ${rel(to)}`);
				return;
			}
			note(rel(dir));
		}
	}

	private ignoredAmong(paths: string[]): Set<string> {
		const r = spawnSync('git', ['check-ignore', '--stdin', '-z'], {
			cwd: this.repo, input: paths.map(p => relative(this.repo, p)).join('\0') + '\0', encoding: 'utf8',
		});
		return new Set(r.stdout.split('\0').filter(Boolean).map(p => join(this.repo, p)));
	}

	/** Where the watches differ from what git's rules call for; empty when they match. */
	private wrongWatches(): string[] {
		const { dirs, files } = this.all();
		const ignored = this.ignoredAmong([...dirs, ...files]);
		const on = watchedInodes();
		const wrong: string[] = [];
		for (const d of dirs) {
			const { ino } = statSync(d);
			const watched = on.has(ino);
			if (watched && ignored.has(d) && this.moved.has(ino)) continue;
			if (ignored.has(d) === watched) wrong.push(`${watched ? 'ignored folder watched' : 'kept folder not watched'}: ${relative(this.repo, d)}`);
		}
		const everything: string[] = [];
		walk(this.repo, everything, [], true);
		walk(this.other, everything, [], true);
		const own = new Set([this.repo, this.other, ...everything].map(d => statSync(d).ino));
		const stray = [...on].filter(inode => !own.has(inode) && !this.moved.has(inode)).length;
		if (stray > 0) wrong.push(`watches on folders no longer in the repository: ${stray}`);
		return wrong;
	}

	private async until(done: () => boolean): Promise<void> {
		const deadline = Date.now() + 5000;
		while (!done() && Date.now() < deadline) await wait(50);
	}

	private async check(): Promise<string[]> {
		await wait(500);   // longer than the watcher gathers folder events
		await this.until(() => this.wrongWatches().length === 0);
		const wrong = this.wrongWatches();
		const { files } = this.all();
		const ignored = this.ignoredAmong(files);
		const kept = files.filter(f => f.endsWith('.ts') && !ignored.has(f));
		const sample = kept.length === 0 ? [] : [...new Set(Array.from({ length: Math.min(4, kept.length) }, () => this.pick(kept)))];
		this.seen.clear();
		for (const f of sample) appendFileSync(f, 'y');
		await this.until(() => sample.every(f => this.seen.has(f)));
		return [...wrong, ...sample.filter(f => !this.seen.has(f)).map(f => `edit not reported: ${relative(this.repo, f)}`)];
	}

	async run(rounds: number): Promise<void> {
		execFileSync('git', ['init', '-q'], { cwd: this.repo });
		writeFileSync(join(this.repo, '.gitignore'), 'ign/\n');
		for (const name of ['a', 'b', 'ign']) this.tree(join(this.repo, name));
		this.watcher.onEvents(events => { for (const e of events) if (e.type !== 'delete') this.seen.add(e.path); });
		await this.watcher.addRepo(this.repo, createFileFilter(this.repo));
		execFileSync('git', ['init', '-q'], { cwd: this.other });
		await this.watcher.addRepo(this.other, createFileFilter(this.other));
		for (let round = 0; round < rounds; round++) {
			// Mostly one change at a time, sometimes a fast run of them.
			for (let n = this.random(3) === 0 ? 2 + this.random(3) : 1; n > 0; n--) this.change();
			const wrong = await this.check();
			assert.deepEqual(wrong, [], `round ${round}; last changes:\n${this.history.slice(-12).join('\n')}`);
		}
	}

	async done(): Promise<void> {
		await this.watcher.close();
		rmSync(this.repo, { recursive: true, force: true });
		rmSync(this.outside, { recursive: true, force: true });
		rmSync(this.other, { recursive: true, force: true });
	}
}

for (const seed of SEEDS) {
	test(`random folder changes leave the watches matching git's rules (seed ${seed})`, { skip }, async () => {
		const run = new Run(seed);
		try {
			await run.run(ROUNDS);
		} finally {
			await run.done();
		}
	});
}

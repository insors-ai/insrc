/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Epic e1bfe4a4, Story s5 (contract sc6): the durable step-state store keeps
 * one file per token under its directory, written before the token is
 * returned; a payload JSON cannot carry, or a failed write, stays in memory;
 * a store without a directory never touches the filesystem.
 *
 * Every test works in a fresh temporary directory, never ~/.insrc.
 *
 * Run: npx tsx --test src/daemon/threads/__tests__/step-state-durable.test.ts
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs, { chmodSync, fstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { getLogger } from '../../../shared/logger.js';
import { LocalStepStateStore, TOUCH_PERSIST_INTERVAL_MS } from '../step-state.js';
import type { DurableStepFile, StepKind } from '../step-state.js';

const HOUR = 60 * 60 * 1_000;

function tempDir(): string { return mkdtempSync(join(tmpdir(), 'insrc-step-state-')); }
function files(dir: string, kind: StepKind): string[] {
	try { return readdirSync(join(dir, kind)).sort(); } catch { return []; }
}
function readFile(dir: string, kind: StepKind, token: string): DurableStepFile {
	return JSON.parse(readFileSync(join(dir, kind, `${token}.json`), 'utf8')) as DurableStepFile;
}

/** Captures the step-state logger's warn and error calls while `fn` runs. */
async function captureLogs(fn: () => Promise<void>): Promise<{ level: 'warn' | 'error'; obj: Record<string, unknown>; msg: string }[]> {
	const log = getLogger('step-state');
	const seen: { level: 'warn' | 'error'; obj: Record<string, unknown>; msg: string }[] = [];
	const { warn, error } = log;
	log.warn = ((obj: Record<string, unknown>, msg: string) => { seen.push({ level: 'warn', obj, msg }); }) as typeof log.warn;
	log.error = ((obj: Record<string, unknown>, msg: string) => { seen.push({ level: 'error', obj, msg }); }) as typeof log.error;
	try { await fn(); } finally { log.warn = warn; log.error = error; }
	return seen;
}

test('write path (files, supersedes, miss rewrites, eviction, touchedAt throttle)', async () => {
	const dir = tempDir();
	try {
		let t = 1_000_000;
		const s = new LocalStepStateStore(() => t, undefined, dir);

		// mint: the file exists as soon as the token is returned.
		const first = await s.mint('workflow', { turn: 1, nested: { list: [1, 'two', null] } });
		assert.deepEqual(files(dir, 'workflow'), [`${first}.json`]);
		assert.deepEqual(readFile(dir, 'workflow', first), {
			format: 1,
			entry: { kind: 'workflow', token: first, touchedAt: new Date(t).toISOString(), status: 'active', payload: { turn: 1, nested: { list: [1, 'two', null] } } },
		});

		// update: exactly one file per live run; the new file names the token it supersedes.
		t += 1;
		const second = await s.update('workflow', first, { turn: 2 });
		assert.deepEqual(files(dir, 'workflow'), [`${second}.json`]);
		assert.equal(readFile(dir, 'workflow', second).supersedes, first);
		assert.deepEqual(readFile(dir, 'workflow', second).entry.payload, { turn: 2 });

		// release: rewritten as finished, no payload.
		await s.release('workflow', second);
		assert.deepEqual(readFile(dir, 'workflow', second).entry, { kind: 'workflow', token: second, touchedAt: new Date(t).toISOString(), status: 'finished', payload: null });

		// take: rewritten as finished, no payload.
		const once = await s.mint('security-review', { repo: '/r' });
		await s.take('security-review', once);
		assert.equal(readFile(dir, 'security-review', once).entry.status, 'finished');
		assert.equal(readFile(dir, 'security-review', once).entry.payload, null);

		// TTL sweep: rewritten as an aged-out active entry with no payload (reload reads it as expired).
		const touched = t;
		const stale = await s.mint('analyze', { n: 1 });
		t += HOUR + 1;
		await s.mint('analyze', { trigger: true });
		assert.deepEqual(readFile(dir, 'analyze', stale).entry, { kind: 'analyze', token: stale, touchedAt: new Date(touched).toISOString(), status: 'active', payload: null });

		// touchedAt is rewritten at most once a minute per token.
		const live = await s.mint('analyze', { live: true });
		const mintedAt = t;
		t += TOUCH_PERSIST_INTERVAL_MS / 2;
		await s.read('analyze', live);
		assert.equal(readFile(dir, 'analyze', live).entry.touchedAt, new Date(mintedAt).toISOString(), 'a read within the minute does not rewrite the file');
		t += TOUCH_PERSIST_INTERVAL_MS;
		await s.read('analyze', live);
		assert.equal(readFile(dir, 'analyze', live).entry.touchedAt, new Date(t).toISOString(), 'a read a minute later rewrites touchedAt');
		assert.deepEqual(readFile(dir, 'analyze', live).entry.payload, { live: true });
		// Updating a token the mint's TTL sweep expires keeps that token's expired miss file.
		const aging = await s.mint('workflow', { turn: 1 });
		const agingAt = t;
		t += HOUR + 1;
		const fresh = await s.update('workflow', aging, { turn: 2 });
		assert.deepEqual(readFile(dir, 'workflow', aging).entry, { kind: 'workflow', token: aging, touchedAt: new Date(agingAt).toISOString(), status: 'active', payload: null }, 'the expired miss file stays');
		assert.equal(readFile(dir, 'workflow', fresh).entry.status, 'active');

		// A touch rewrite keeps the file's supersedes.
		const turn1 = await s.mint('analyze', { turn: 1 });
		const turn2 = await s.update('analyze', turn1, { turn: 2 });
		t += TOUCH_PERSIST_INTERVAL_MS;
		await s.read('analyze', turn2);
		assert.equal(readFile(dir, 'analyze', turn2).entry.touchedAt, new Date(t).toISOString());
		assert.equal(readFile(dir, 'analyze', turn2).supersedes, turn1, 'the rewrite keeps supersedes');

		// LRU eviction deletes the evicted entry's file.
		const lruDir = tempDir();
		try {
			const lru = new LocalStepStateStore(() => t, undefined, lruDir);
			const oldest = await lru.mint('workflow', { i: 0 });
			for (let i = 1; i <= 100; i++) { t += 1; await lru.mint('workflow', { i }); }
			assert.equal(files(lruDir, 'workflow').includes(`${oldest}.json`), false, 'the evicted entry has no file');
			assert.equal(files(lruDir, 'workflow').length, 100);

			// At capacity, an update whose previous turn is the oldest entry never evicts that turn before its
			// replacement is written: the replacement's file exists and the previous file goes after it.
			const full = new LocalStepStateStore(() => t, undefined, lruDir);
			const previous = await full.mint('analyze', { turn: 1 });
			for (let i = 1; i < 100; i++) { t += 1; await full.mint('analyze', { i }); }
			const youngest = (await full.listLocal('analyze'))[0]!.token;
			t += 1;
			const replacement = await full.update('analyze', previous, { turn: 2 });
			assert.equal(readFile(lruDir, 'analyze', replacement).supersedes, previous);
			assert.equal(files(lruDir, 'analyze').includes(`${previous}.json`), false);
			assert.equal(files(lruDir, 'analyze').length, 100, 'the previous turn freed its own slot; nothing else was evicted');
			assert.notEqual(await full.read('analyze', youngest), undefined);
		} finally { rmSync(lruDir, { recursive: true, force: true }); }

		assert.equal(readdirSync(join(dir, 'workflow')).some(f => f.startsWith('.tmp-')), false, 'no temp file is left behind');
	} finally { rmSync(dir, { recursive: true, force: true }); }
});

test('unsafe payload and failed write stay in memory', async () => {
	const dir = tempDir();
	try {
		const s = new LocalStepStateStore(Date.now, undefined, dir);
		let token = '';
		const unsafeLogs = await captureLogs(async () => { token = await s.mint('workflow', { outputs: { s1: new Map([['a', 1]]) } }); });
		assert.deepEqual(files(dir, 'workflow'), [], 'no file for a payload JSON cannot carry');
		const kept = await s.read('workflow', token) as { payload: { outputs: { s1: Map<string, number> } } };
		assert.equal(kept.payload.outputs.s1.get('a'), 1, 'the run is still served from memory');
		assert.equal(unsafeLogs.length, 1);
		assert.equal(unsafeLogs[0]!.level, 'warn');
		assert.deepEqual(unsafeLogs[0]!.obj, { kind: 'workflow', path: '$.outputs.s1' });

		for (const bad of [[1, undefined], Object.assign([1], { extra: 2 }), { d: new Date(0) }, { n: Number.NaN }, { z: -0 }, { b: 1n }, { set: new Set([1]) }]) {
			const logs = await captureLogs(async () => { await s.mint('analyze', bad); });
			assert.equal(logs.length, 1, `warned for ${String(Object.keys(bad))}`);
		}
		assert.deepEqual(files(dir, 'analyze'), []);

		// A failed write (the store's directory is a regular file): logged, no file, run kept in memory.
		const blocked = join(dir, 'blocked');
		writeFileSync(blocked, 'not a directory');
		const failing = new LocalStepStateStore(Date.now, undefined, blocked);
		let failed = '';
		const failLogs = await captureLogs(async () => { failed = await failing.mint('analyze', { n: 1 }); });
		assert.equal(failLogs.length, 1);
		assert.equal(failLogs[0]!.level, 'error');
		assert.equal(failLogs[0]!.obj['kind'], 'analyze');
		assert.equal(failLogs[0]!.obj['token'], failed);
		assert.equal(typeof failLogs[0]!.obj['errno'], 'string');
		assert.deepEqual((await failing.read('analyze', failed) as { payload: unknown }).payload, { n: 1 });

		// A replacement turn that cannot be written leaves the previous turn's file in place (still resumable after a restart).
		const kept2 = new LocalStepStateStore(Date.now, undefined, dir);
		const before = await kept2.mint('workflow', { turn: 1 });
		chmodSync(join(dir, 'workflow'), 0o500);
		let after = '';
		try {
			const logs = await captureLogs(async () => { after = await kept2.update('workflow', before, { turn: 2 }); });
			assert.equal(logs.filter(l => l.level === 'error').length, 1);
		} finally { chmodSync(join(dir, 'workflow'), 0o700); }
		assert.deepEqual(readFile(dir, 'workflow', before).entry.payload, { turn: 1 }, 'the previous turn keeps its file');
		assert.equal(files(dir, 'workflow').includes(`${after}.json`), false);
		assert.deepEqual((await kept2.read('workflow', after) as { payload: unknown }).payload, { turn: 2 }, 'the new turn runs from memory');
		// The next turn that is written replaces the earlier turn's stand-in file: one file for the run again.
		const third = await kept2.update('workflow', after, { turn: 3 });
		assert.deepEqual(files(dir, 'workflow'), [`${third}.json`], 'turn 1\'s stand-in file is gone once turn 3 has its own');
		assert.equal(readFile(dir, 'workflow', third).supersedes, before, 'it names the file it replaces');
		// At capacity, updating the oldest token after a failed turn keeps the run's stand-in file until the replacement is written.
		const capDir = tempDir();
		try {
			let ct = 9_000_000;
			const cap = new LocalStepStateStore(() => ct, undefined, capDir);
			const t1 = await cap.mint('workflow', { turn: 1 });
			ct += 1;
			chmodSync(join(capDir, 'workflow'), 0o500);
			let t2 = '';
			try { await captureLogs(async () => { t2 = await cap.update('workflow', t1, { turn: 2 }); }); }
			finally { chmodSync(join(capDir, 'workflow'), 0o700); }
			for (let i = 0; i < 99; i++) { ct += 1; await cap.mint('workflow', { other: i }); }
			ct += 1;
			// The replacement cannot be written either: the evicted oldest turn must not take the run's only file with it.
			// (Only temp-file creation fails, so a wrong deletion would still go through.)
			const realOpen = fs.openSync;
			fs.openSync = ((path: fs.PathLike, flags?: fs.OpenMode, mode?: fs.Mode | null) => {
				if (String(path).includes('.tmp-')) throw Object.assign(new Error('ENOSPC: no space left'), { code: 'ENOSPC' });
				return realOpen(path, flags, mode);
			}) as typeof fs.openSync;
			syncBuiltinESMExports();
			let t3 = '';
			try { await captureLogs(async () => { t3 = await cap.update('workflow', t2, { turn: 3 }); }); }
			finally { fs.openSync = realOpen; syncBuiltinESMExports(); }
			assert.deepEqual(readFile(capDir, 'workflow', t1).entry.payload, { turn: 1 }, 'the stand-in file survives the eviction');
			ct += 1;
			const t4 = await cap.update('workflow', t3, { turn: 4 });
			assert.equal(files(capDir, 'workflow').includes(`${t1}.json`), false, 'the stand-in file is removed after a replacement is written');
			assert.equal(readFile(capDir, 'workflow', t4).supersedes, t1);
		} finally { rmSync(capDir, { recursive: true, force: true }); }

		// A run that leaves without a file of its own takes the stand-in file with it.
		const a1 = await kept2.mint('workflow', { run: 'b', turn: 1 });
		chmodSync(join(dir, 'workflow'), 0o500);
		let a2 = '';
		try { await captureLogs(async () => { a2 = await kept2.update('workflow', a1, { run: 'b', turn: 2 }); }); }
		finally { chmodSync(join(dir, 'workflow'), 0o700); }
		await kept2.release('workflow', a2);
		assert.equal(files(dir, 'workflow').includes(`${a1}.json`), false, 'the stand-in file leaves with the run');

		// A finished run whose miss rewrite fails has its file deleted instead, so a restart never brings it back as active.
		const once = await kept2.mint('security-review', { confirm: true });
		const realOpen = fs.openSync;
		fs.openSync = ((path: fs.PathLike, flags?: fs.OpenMode, mode?: fs.Mode | null) => {
			if (String(path).includes('.tmp-')) throw Object.assign(new Error('ENOSPC: no space left'), { code: 'ENOSPC' });
			return realOpen(path, flags, mode);
		}) as typeof fs.openSync;
		syncBuiltinESMExports();
		try { await captureLogs(async () => { await kept2.take('security-review', once); }); }
		finally { fs.openSync = realOpen; syncBuiltinESMExports(); }
		assert.equal(files(dir, 'security-review').includes(`${once}.json`), false, 'the used token has no active file left');

		// A failed directory sync after the rename is not a failed write: the file stays, no memory-only error, and the
		// once-a-minute touch rule still holds.
		const original = fs.fsyncSync;
		fs.fsyncSync = ((fd: number) => { if (fstatSync(fd).isDirectory()) throw new Error('EIO: directory sync failed'); return original(fd); }) as typeof fs.fsyncSync;
		syncBuiltinESMExports();
		try {
			let t = 5_000_000;
			const synced = new LocalStepStateStore(() => t, undefined, dir);
			let tok = '';
			const logs = await captureLogs(async () => {
				tok = await synced.mint('security-review', { n: 1 });
				t += TOUCH_PERSIST_INTERVAL_MS;
				await synced.read('security-review', tok);
				const rewrittenAt = t;
				t += 1;
				await synced.read('security-review', tok);
				assert.equal(readFile(dir, 'security-review', tok).entry.touchedAt, new Date(rewrittenAt).toISOString(), 'no second rewrite within the minute');
			});
			assert.equal(logs.some(l => l.level === 'error'), false, 'not reported as a failed write');
			assert.equal(logs.filter(l => l.level === 'warn').length, 2, 'each directory sync failure is warned');
			assert.equal(readFile(dir, 'security-review', tok).entry.status, 'active');
		} finally { fs.fsyncSync = original; syncBuiltinESMExports(); }
	} finally { rmSync(dir, { recursive: true, force: true }); }
});

test('no durableDir writes nothing', async () => {
	const touched: string[] = [];
	const names = ['mkdirSync', 'openSync', 'writeFileSync', 'fsyncSync', 'renameSync', 'rmSync', 'closeSync'] as const;
	const originals = new Map<string, unknown>(names.map(n => [n, fs[n]]));
	for (const n of names) {
		const original = fs[n] as (...a: unknown[]) => unknown;
		(fs as unknown as Record<string, unknown>)[n] = (...a: unknown[]) => { touched.push(n); return original(...a); };
	}
	syncBuiltinESMExports();
	try {
		let t = 1_000_000;
		const s = new LocalStepStateStore(() => t);
		const a = await s.mint('workflow', { n: 1 });
		const b = await s.update('workflow', a, { n: 2 });
		t += TOUCH_PERSIST_INTERVAL_MS + 1;
		await s.read('workflow', b);
		await s.release('workflow', b);
		const c = await s.mint('security-review', { n: 3 });
		await s.take('security-review', c);
		await s.mint('analyze', { m: new Map() });
		t += HOUR + 1;
		await s.mint('analyze', { trigger: true });
	} finally {
		for (const n of names) (fs as unknown as Record<string, unknown>)[n] = originals.get(n);
		syncBuiltinESMExports();
	}
	assert.deepEqual(touched, [], 'a memory-only store makes no filesystem call');
});

test('reload (same token in a new store, leftovers, supersedes, ageing, bad files, pruning, missing directory)', async () => {
	const dir = tempDir();
	try {
		let t = Date.parse('2026-12-29T10:00:00.000Z');
		const first = new LocalStepStateStore(() => t, undefined, dir);

		// Same token in a new store: payload and meta intact.
		const payload = { meta: { workflow: 'design.story', repo: '/r', step: 3 }, outputs: { s1: { text: 'x', list: [1, null, 'y'] } } };
		const minted = await first.mint('workflow', { meta: { workflow: 'design.story', repo: '/r', step: 2 } });
		t += 1_000;
		const live = await first.update('workflow', minted, payload);
		const nullTurn = await first.update('analyze', await first.mint('analyze', { n: 0 }), null);
		const finished = await first.mint('security-review', { repo: '/r' });
		await first.take('security-review', finished);

		// A leftover temp file and an older turn whose file a later one supersedes.
		writeFileSync(join(dir, 'workflow', '.tmp-leftover-1-1'), '{"partial":');
		const older = 'olderTurnToken';
		writeFileSync(join(dir, 'workflow', `${older}.json`), JSON.stringify({ format: 1, entry: { kind: 'workflow', token: older, touchedAt: new Date(t).toISOString(), status: 'active', payload: { old: true } } }));
		const newer = 'newerTurnToken';
		writeFileSync(join(dir, 'workflow', `${newer}.json`), JSON.stringify({ format: 1, entry: { kind: 'workflow', token: newer, touchedAt: new Date(t).toISOString(), status: 'active', payload: { new: true } }, supersedes: older }));

		// An active entry that will age past the TTL while the daemon is down.
		const aging = await first.mint('analyze', { n: 1 });
		const agingTouched = t;

		// Bad files: corrupt JSON, wrong format, a token that does not match the file name, a kind that does not match the directory.
		const bad = {
			corrupt: join(dir, 'analyze', 'corrupt.json'),
			format: join(dir, 'analyze', 'format2.json'),
			token: join(dir, 'analyze', 'nameMismatch.json'),
			kind: join(dir, 'analyze', 'kindMismatch.json'),
		};
		writeFileSync(bad.corrupt, '{ not json');
		writeFileSync(bad.format, JSON.stringify({ format: 2, entry: { kind: 'analyze', token: 'format2', touchedAt: new Date(t).toISOString(), status: 'active', payload: {} } }));
		writeFileSync(bad.token, JSON.stringify({ format: 1, entry: { kind: 'analyze', token: 'other', touchedAt: new Date(t).toISOString(), status: 'active', payload: {} } }));
		writeFileSync(bad.kind, JSON.stringify({ format: 1, entry: { kind: 'workflow', token: 'kindMismatch', touchedAt: new Date(t).toISOString(), status: 'active', payload: {} } }));

		t += 2 * HOUR;
		// The live workflow turn is touched just before the restart so it is inside the TTL.
		const restartAt = t;
		const touch = JSON.parse(readFileSync(join(dir, 'workflow', `${live}.json`), 'utf8')) as DurableStepFile;
		writeFileSync(join(dir, 'workflow', `${live}.json`), JSON.stringify({ ...touch, entry: { ...touch.entry, touchedAt: new Date(restartAt - 60_000).toISOString() } }));
		writeFileSync(join(dir, 'workflow', `${newer}.json`), JSON.stringify({ format: 1, entry: { kind: 'workflow', token: newer, touchedAt: new Date(restartAt - 60_000).toISOString(), status: 'active', payload: { new: true } }, supersedes: older }));

		const nullFile = JSON.parse(readFileSync(join(dir, 'analyze', `${nullTurn}.json`), 'utf8')) as DurableStepFile;
		writeFileSync(join(dir, 'analyze', `${nullTurn}.json`), JSON.stringify({ ...nullFile, entry: { ...nullFile.entry, touchedAt: new Date(restartAt - 60_000).toISOString() } }));

		let second!: LocalStepStateStore;
		const logs = await captureLogs(async () => { second = new LocalStepStateStore(() => t, undefined, dir); });

		const read = await second.read('workflow', live) as { payload: unknown };
		assert.deepEqual(read.payload, payload, 'same token, payload and meta intact');
		assert.deepEqual((await second.read('workflow', newer) as { payload: unknown }).payload, { new: true });
		assert.equal((await second.read('analyze', nullTurn) as { payload: unknown }).payload, null, 'a live null payload reloads as live');

		assert.equal(readdirSync(join(dir, 'workflow')).some(f => f.startsWith('.tmp-')), false, 'temp leftover removed');
		assert.equal(files(dir, 'workflow').includes(`${older}.json`), false, 'superseded file dropped');
		assert.equal(await second.read('workflow', older), undefined, 'a superseded token gets no miss record');

		assert.deepEqual(await second.read('analyze', aging), { error: 'step-expired', token: aging, touchedAt: new Date(agingTouched).toISOString() });
		assert.equal(readFile(dir, 'analyze', aging).entry.payload, null, 'the aged file is rewritten as expired');
		assert.deepEqual(await second.read('security-review', finished), { error: 'step-finished', token: finished });

		for (const path of Object.values(bad)) {
			assert.equal(fs.existsSync(path), true, `${path} left in place`);
			assert.equal(logs.some(l => l.level === 'warn' && l.obj['path'] === path), true, `warned naming ${path}`);
		}

		// Pruning: a miss file older than 7 days and the oldest beyond 1,000 per kind are removed at reload.
		const pruneDir = tempDir();
		try {
			const base = t;
			mkdirSync(join(pruneDir, 'analyze'));
			const write = (token: string, ageMs: number) => {
				const path = join(pruneDir, 'analyze', `${token}.json`);
				writeFileSync(path, JSON.stringify({ format: 1, entry: { kind: 'analyze', token, touchedAt: new Date(base - ageMs).toISOString(), status: 'finished', payload: null } }));
				utimesSync(path, new Date(base - ageMs), new Date(base - ageMs));
			};
			write('ancient', 8 * 24 * HOUR);
			for (let i = 0; i < 1_001; i++) write(`m${String(i).padStart(4, '0')}`, (1_001 - i) * 1_000);
			const pruned = new LocalStepStateStore(() => base, undefined, pruneDir);
			assert.equal(fs.existsSync(join(pruneDir, 'analyze', 'ancient.json')), false, 'past 7 days pruned');
			assert.equal(await pruned.read('analyze', 'ancient'), undefined);
			assert.equal(fs.existsSync(join(pruneDir, 'analyze', 'm0000.json')), false, 'the oldest beyond 1,000 pruned');
			assert.deepEqual(await pruned.read('analyze', 'm0001'), { error: 'step-finished', token: 'm0001' });
			assert.equal(files(pruneDir, 'analyze').length, 1_000);
		} finally { rmSync(pruneDir, { recursive: true, force: true }); }

		// A null-payload entry that ages out while the daemon is down for over 7 days expires at reload (not pruned).
		const downDir = tempDir();
		try {
			let dt = Date.parse('2026-12-01T10:00:00.000Z');
			const before = new LocalStepStateStore(() => dt, undefined, downDir);
			const nullLive = await before.mint('workflow', null);
			utimesSync(join(downDir, 'workflow', `${nullLive}.json`), new Date(dt), new Date(dt));
			dt += 10 * 24 * HOUR;
			const after = new LocalStepStateStore(() => dt, undefined, downDir);
			assert.deepEqual(await after.read('workflow', nullLive), { error: 'step-expired', token: nullLive, touchedAt: '2026-12-01T10:00:00.000Z' });
			assert.equal(fs.existsSync(join(downDir, 'workflow', `${nullLive}.json`)), true, 'its expired file is kept');

			// A file with a payload whose modification time is long after its touchedAt (e.g. restored from a backup) also expires now.
			const restored = 'restoredToken';
			const restoredPath = join(downDir, 'analyze', `${restored}.json`);
			mkdirSync(join(downDir, 'analyze'), { recursive: true });
			writeFileSync(restoredPath, JSON.stringify({ format: 1, entry: { kind: 'analyze', token: restored, touchedAt: new Date(dt - 20 * 24 * HOUR).toISOString(), status: 'active', payload: { n: 1 } } }));
			utimesSync(restoredPath, new Date(dt - 9 * 24 * HOUR), new Date(dt - 9 * 24 * HOUR));
			const again = new LocalStepStateStore(() => dt, undefined, downDir);
			assert.equal((await again.read('analyze', restored) as { error?: string }).error, 'step-expired');
			assert.equal(readFile(downDir, 'analyze', restored).entry.payload, null, 'rewritten as expired');
		} finally { rmSync(downDir, { recursive: true, force: true }); }

		// A missing directory loads nothing and throws nothing.
		const missing = join(dir, 'does-not-exist');
		const empty = new LocalStepStateStore(() => t, undefined, missing);
		assert.equal(await empty.read('workflow', live), undefined);
		assert.equal(fs.existsSync(missing), false, 'construction does not create the directory');
	} finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a replaced turn whose delete failed stays dropped after its run finishes or expires', async () => {
	const dir = tempDir();
	try {
		let t = 1_000_000;
		const s = new LocalStepStateStore(() => t, undefined, dir);
		/** Mints a run's first turn, replaces it, and puts the first turn's file back as a failed delete would leave it. */
		const replacedRun = async (kind: StepKind): Promise<{ first: string; second: string }> => {
			const first = await s.mint(kind, { turn: 1 });
			const leftover = readFileSync(join(dir, kind, `${first}.json`), 'utf8');
			t += 1;
			const second = await s.update(kind, first, { turn: 2 });
			writeFileSync(join(dir, kind, `${first}.json`), leftover);
			return { first, second };
		};

		// Finished: the release rewrite keeps naming the replaced turn.
		const finished = await replacedRun('workflow');
		await s.release('workflow', finished.second);
		assert.equal(readFile(dir, 'workflow', finished.second).supersedes, finished.first);

		// Expired by the TTL sweep: the same.
		const swept = await replacedRun('analyze');
		t += HOUR + 1;
		await s.mint('analyze', { trigger: true });
		assert.equal(readFile(dir, 'analyze', swept.second).entry.payload, null);
		assert.equal(readFile(dir, 'analyze', swept.second).supersedes, swept.first);

		// Aged while the daemon was down: the reload rewrite keeps it too.
		const down = await replacedRun('security-review');
		t += HOUR + 1;
		const afterDown = new LocalStepStateStore(() => t, undefined, dir);
		assert.equal(readFile(dir, 'security-review', down.second).supersedes, down.first);
		assert.equal(await afterDown.read('security-review', down.first), undefined, 'the replaced turn is not loaded');

		// After a restart none of the replaced turns comes back as a live run, and their files are gone.
		const restarted = new LocalStepStateStore(() => t, undefined, dir);
		for (const [kind, run] of [['workflow', finished], ['analyze', swept], ['security-review', down]] as const) {
			assert.equal(await restarted.read(kind, run.first), undefined, `${kind}: the replaced turn is not a live run`);
			assert.equal(files(dir, kind).includes(`${run.first}.json`), false, `${kind}: its file is dropped`);
		}
		assert.deepEqual(await restarted.read('workflow', finished.second), { error: 'step-finished', token: finished.second });
	} finally { rmSync(dir, { recursive: true, force: true }); }
});

test('an earlier turn whose delete keeps failing is carried on each later turn and dropped at reload', async () => {
	const dir = tempDir();
	const realRm = fs.rmSync;
	let blocked: string | undefined;
	fs.rmSync = ((path: fs.PathLike, options?: fs.RmOptions) => {
		if (blocked !== undefined && String(path).endsWith(`${blocked}.json`)) throw Object.assign(new Error('EACCES'), { code: 'EACCES' });
		return realRm(path, options);
	}) as typeof fs.rmSync;
	syncBuiltinESMExports();
	try {
		let t = 1_000_000;
		const s = new LocalStepStateStore(() => t, undefined, dir);
		const logs = await captureLogs(async () => {
			const a = await s.mint('workflow', { turn: 1 });
			blocked = a;
			t += 1;
			const b = await s.update('workflow', a, { turn: 2 });
			assert.deepEqual(readFile(dir, 'workflow', b).leftovers, [a], 'B names A, whose delete failed');
			t += 1;
			const c = await s.update('workflow', b, { turn: 3 });
			assert.equal(files(dir, 'workflow').includes(`${b}.json`), false, 'B was deleted');
			assert.deepEqual(readFile(dir, 'workflow', c).leftovers, [a], 'C still names A: its delete failed again');
			assert.equal(readFile(dir, 'workflow', c).supersedes, b);

			// After a restart A is not a live run and its file is dropped; C is the run.
			blocked = undefined;
			const restarted = new LocalStepStateStore(() => t, undefined, dir);
			assert.equal(await restarted.read('workflow', a), undefined, 'A is not loaded');
			assert.equal(files(dir, 'workflow').includes(`${a}.json`), false, 'A\'s file is dropped');
			assert.deepEqual(files(dir, 'workflow'), [`${c}.json`]);

			// The next turn retries the delete: once it works, nothing is carried.
			const d1 = await s.mint('analyze', { turn: 1 });
			blocked = d1;
			t += 1;
			const d2 = await s.update('analyze', d1, { turn: 2 });
			blocked = undefined;
			t += 1;
			const d3 = await s.update('analyze', d2, { turn: 3 });
			assert.deepEqual(files(dir, 'analyze'), [`${d3}.json`], 'the retried delete removed D1');
			assert.equal(readFile(dir, 'analyze', d3).leftovers, undefined);
		});
		assert.ok(logs.some(l => l.level === 'error' && /could not delete/.test(l.msg)), 'the failed delete is logged');
	} finally {
		fs.rmSync = realRm; syncBuiltinESMExports();
		rmSync(dir, { recursive: true, force: true });
	}
});

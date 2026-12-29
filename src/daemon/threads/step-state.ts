/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Shared step-state store (Epic 86197ac6, Story s1, contract sc2): the MCP
 * step tokens of analysis and workflow, held once on the main thread so a
 * session served by a new worker (after an idle release or a failure) resumes
 * its step exactly as today. Workers reach it through the hub.
 *
 * Each kind keeps today's lifecycle: a 100-entry cap evicting the least
 * recently touched, a 1-hour idle TTL swept on every mint, a read that
 * refreshes the expiry, and its own update rule. State is still lost when the
 * daemon restarts. Payloads are stored as a structured clone, the same copy a
 * worker's payload becomes when it crosses threads.
 *
 * Epic e1bfe4a4, Story s5 (contract sc6): a token whose run finished (released,
 * or consumed by take) or expired (swept, or past its TTL on take) is
 * remembered as a miss record, so read and take can say which it was instead
 * of answering as if the token were unknown. Miss records are kept 7 days and
 * at most 1,000 per kind. A superseded or LRU-evicted token keeps no record.
 *
 * Built with a durable directory (the daemon passes PATHS.stepState), the
 * store also keeps one file per token at <dir>/<kind>/<token>.json, written by
 * temp file, fsync and rename before the token is returned. A payload that
 * JSON cannot carry exactly, or a write that fails, stays in memory only with
 * a logged warning or error: the run works until the daemon restarts. Without
 * a directory nothing touches the filesystem.
 */

import { assertNoSessionPersistence } from '../../shared/connection-persistence.js';
import { randomBytes } from 'node:crypto';
import { closeSync, fsyncSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { getLogger } from '../../shared/logger.js';
import type { HubClient, HubHandlers } from './channel.js';

const log = getLogger('step-state');

export type StepKind = 'analyze' | 'workflow' | 'security-review';
export const STEP_KINDS: readonly StepKind[] = ['analyze', 'workflow', 'security-review'];

export interface StepStateEntry<P> {
	readonly token: string;
	readonly kind: StepKind;
	readonly payload: P;
	readonly touchedAt: number;
}

/** sc6: what read and take return for a token whose run finished or expired. */
export type StepLookupMiss =
	| { readonly error: 'step-finished'; readonly token: string }
	| { readonly error: 'step-expired'; readonly token: string; readonly touchedAt: string };

export function isStepLookupMiss(value: unknown): value is StepLookupMiss {
	if (typeof value !== 'object' || value === null) return false;
	const error = (value as { error?: unknown }).error;
	return error === 'step-finished' || error === 'step-expired';
}

/** How long a miss record is kept, and how many per kind. */
export const MISS_RETENTION_MS = 7 * 24 * 60 * 60 * 1_000;
export const MAX_MISS_RECORDS = 1_000;

/** sc6: the persisted form of one step run (the `entry` of its file). */
export interface DurableStepEntry {
	readonly kind: StepKind;
	readonly token: string;
	readonly touchedAt: string;
	readonly status: 'active' | 'finished';
	readonly payload: unknown;
}

/** The file at <durableDir>/<kind>/<token>.json. */
export interface DurableStepFile {
	readonly format: 1;
	readonly entry: DurableStepEntry;
	/** The token this turn replaced; reload drops that token's file. */
	readonly supersedes?: string | undefined;
	/** Earlier turns of the run whose files could not be deleted; reload drops them too. */
	readonly leftovers?: readonly string[] | undefined;
}

export const DURABLE_FORMAT = 1;
/** The temp-file prefix of an entry write; reload removes leftovers. */
export const DURABLE_TEMP_PREFIX = '.tmp-';
/** A read rewrites the file's touchedAt at most this often per token. */
export const TOUCH_PERSIST_INTERVAL_MS = 60 * 1_000;

/**
 * The path of the first value JSON cannot carry exactly (a Map, Set, Date,
 * function, bigint, symbol, class instance, undefined inside an array,
 * non-finite number or cycle), or undefined when the value is JSON-safe.
 */
export function firstJsonUnsafePath(value: unknown, path = '$', seen: Set<object> = new Set()): string | undefined {
	switch (typeof value) {
		case 'string': case 'boolean': return undefined;
		case 'number': return Number.isFinite(value) && !Object.is(value, -0) ? undefined : path;
		case 'undefined': case 'function': case 'bigint': case 'symbol': return path;
	}
	if (value === null) return undefined;
	const obj = value as object;
	if (seen.has(obj)) return path;
	seen.add(obj);
	try {
		if (Array.isArray(obj)) {
			if (Object.keys(obj).length !== obj.length) return path;   // holes or named properties JSON would drop
			for (let i = 0; i < obj.length; i++) {
				const bad = firstJsonUnsafePath(obj[i], `${path}[${i}]`, seen);
				if (bad !== undefined) return bad;
			}
			return undefined;
		}
		const proto = Object.getPrototypeOf(obj) as unknown;
		if (proto !== Object.prototype && proto !== null) return path;
		for (const [key, v] of Object.entries(obj)) {
			if (v === undefined) continue;   // JSON drops the key; reading it back gives undefined either way
			const bad = firstJsonUnsafePath(v, `${path}.${key}`, seen);
			if (bad !== undefined) return bad;
		}
		return undefined;
	} finally {
		seen.delete(obj);
	}
}

/** Why a parsed entry file cannot be loaded for <kind>/<token>.json, or undefined when it can. */
function durableFileProblem(file: unknown, kind: StepKind, token: string): string | undefined {
	if (typeof file !== 'object' || file === null) return 'not an object';
	const f = file as Partial<Record<keyof DurableStepFile, unknown>>;
	if (f.format !== DURABLE_FORMAT) return `format ${JSON.stringify(f.format)} is not ${DURABLE_FORMAT}`;
	if (f.supersedes !== undefined && typeof f.supersedes !== 'string') return 'supersedes is not a string';
	if (f.leftovers !== undefined && !(Array.isArray(f.leftovers) && f.leftovers.every(t => typeof t === 'string'))) return 'leftovers is not a list of tokens';
	const e = f.entry;
	if (typeof e !== 'object' || e === null) return 'entry is not an object';
	const entry = e as Partial<Record<keyof DurableStepEntry, unknown>>;
	if (entry.kind !== kind) return `entry kind ${JSON.stringify(entry.kind)} does not match the directory '${kind}'`;
	if (entry.token !== token) return 'entry token does not match the file name';
	if (typeof entry.touchedAt !== 'string' || Number.isNaN(Date.parse(entry.touchedAt))) return 'touchedAt is not a date';
	if (entry.status !== 'active' && entry.status !== 'finished') return `status ${JSON.stringify(entry.status)} is unknown`;
	if (!('payload' in entry)) return 'payload is missing';
	return undefined;
}

export interface StepLifecycle {
	/** Analyze and workflow rotate tokens on update. */
	readonly update: 'rotate-token';
	readonly maxEntries: number;
	readonly ttlMs: number;
	/** A read refreshes touchedAt, as today. */
	readonly readRefreshes: true;
}

export interface SharedStepStateStore {

	lifecycle(kind: StepKind): StepLifecycle;
	mint<P>(kind: StepKind, payload: P): Promise<string>;
	/**
	 * The entry (refreshing its expiry), a StepLookupMiss when the token's run
	 * finished or expired, or undefined when the token is not known (never
	 * issued, superseded by a later turn, evicted, or its record pruned).
	 */
	read<P>(kind: StepKind, token: string): Promise<StepStateEntry<P> | StepLookupMiss | undefined>;
	/**
	 * Atomically reads AND deletes `token` in one step -- single-use retrieval
	 * for a kind whose resume is meant to be a one-time decision (e.g.
	 * security-review's confirm_wait). An entry past its kind's ttlMs since
	 * last touch is treated the same as absent (expiry IS enforced here,
	 * unlike a plain `read`, which only refreshes it). Concurrent or repeated
	 * calls with the SAME token: only the FIRST ever returns the entry, even
	 * when raced -- the lookup-and-delete is one synchronous step with no
	 * `await` in between, so no second call can observe the entry before it
	 * is gone, on the main thread or (one request at a time) through the hub.
	 * Later calls get { error: 'step-finished' }; an entry past its TTL gets
	 * { error: 'step-expired' }.
	 */
	take<P>(kind: StepKind, token: string): Promise<StepStateEntry<P> | StepLookupMiss | undefined>;
	/**
	 * Returns the token to use next: the same one for a stable-token kind (whose
	 * token must exist), a new one otherwise (the old one, if any, is released).
	 */
	update<P>(kind: StepKind, token: string | undefined, payload: P): Promise<string>;
	release(kind: StepKind, token: string): Promise<void>;
	/**
	 * Every live entry of `kind`, most recently touched first, read synchronously (the team gate asks while it decides).
	 * Changes nothing: no expiry moves, and an entry past its time to live is left out (not swept; the next mint does the
	 * sweeping). Only the main thread, which holds the entries, can answer: a worker's store throws.
	 */
	listLocal<P>(kind: StepKind): readonly StepStateEntry<P>[];
	/** ONLY for tests. */
	clearForTests(kind: StepKind): Promise<void>;
	/** ONLY for tests. */
	sizeForTests(kind: StepKind): Promise<number>;
}

const LIFECYCLES: Readonly<Record<StepKind, StepLifecycle>> = {
	'analyze':         { update: 'rotate-token', maxEntries: 100, ttlMs: 60 * 60 * 1_000, readRefreshes: true },
	'workflow':        { update: 'rotate-token', maxEntries: 100, ttlMs: 60 * 60 * 1_000, readRefreshes: true },
	'security-review': { update: 'rotate-token', maxEntries: 100, ttlMs: 60 * 60 * 1_000, readRefreshes: true },
};

export class StepStateNotFound extends Error {
	constructor(readonly kind: StepKind, readonly token: string) {
		super(`${kind} state token '${token}' not found`);
		this.name = 'StepStateNotFound';
	}
}

interface Entry {
	payload: unknown;
	readonly createdAt: number;
	touchedAt: number;
	/** The entry has a file (a durable store wrote it). */
	durable?: boolean | undefined;
	/** The touchedAt last written to the file. */
	persistedTouch?: number | undefined;
	/** The token this entry's file names as superseded. */
	supersedes?: string | undefined;
	/** Earlier turns of this run whose files could not be deleted: retried on each turn, named in this entry's file. */
	leftovers?: string[] | undefined;
	/**
	 * An entry without a file of its own (a failed write or an unsafe payload):
	 * the token whose file still stands for this run (an earlier turn), removed
	 * once a later turn has a file or the run leaves.
	 */
	standInFile?: string | undefined;
}
interface MissRecord { readonly miss: StepLookupMiss; readonly at: number; }

function mintToken(): string {
	return randomBytes(16).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}

/** The store itself; lives on the main thread. */
export class LocalStepStateStore implements SharedStepStateStore {
	private readonly stores = new Map<StepKind, Map<string, Entry>>(STEP_KINDS.map(k => [k, new Map()]));
	private readonly misses = new Map<StepKind, Map<string, MissRecord>>(STEP_KINDS.map(k => [k, new Map()]));

	private tempSeq = 0;

	constructor(
		private readonly now: () => number = () => Date.now(),
		_assertOwner?: (owner: string) => void,
		private readonly durableDir?: string | undefined,
	) {
		if (durableDir !== undefined) for (const kind of STEP_KINDS) this.reload(kind);
	}

	lifecycle(kind: StepKind): StepLifecycle { return LIFECYCLES[kind]; }

	async mint<P>(kind: StepKind, payload: P): Promise<string> { assertNoSessionPersistence(); return this.mintSync(kind, payload); }

	async read<P>(kind: StepKind, token: string): Promise<StepStateEntry<P> | StepLookupMiss | undefined> {
		assertNoSessionPersistence();
		const entry = this.map(kind).get(token);
		if (entry === undefined) return this.missFor(kind, token);
		entry.touchedAt = this.now();
		if (entry.durable === true && entry.touchedAt - (entry.persistedTouch ?? 0) >= TOUCH_PERSIST_INTERVAL_MS) {
			if (this.writeFile(kind, token, this.activeFile(kind, token, entry))) entry.persistedTouch = entry.touchedAt;
		}
		return { token, kind, payload: structuredClone(entry.payload) as P, touchedAt: entry.touchedAt };
	}

	async take<P>(kind: StepKind, token: string): Promise<StepStateEntry<P> | StepLookupMiss | undefined> {
		assertNoSessionPersistence();
		const store = this.map(kind);
		const entry = store.get(token);
		if (entry === undefined) return this.missFor(kind, token);
		store.delete(token);
		const { ttlMs } = LIFECYCLES[kind];
		if (this.now() - entry.touchedAt > ttlMs) return this.recordExpired(kind, token, entry);
		this.recordFinished(kind, token, entry);
		return { token, kind, payload: structuredClone(entry.payload) as P, touchedAt: entry.touchedAt };
	}

	async update<P>(kind: StepKind, token: string | undefined, payload: P): Promise<string> {
		assertNoSessionPersistence();

		const previous = token !== undefined ? this.map(kind).get(token) : undefined;
		// The file that stands for this run before this turn: the previous turn's own, or the one it inherited.
		// The replacement's file names it as superseded, so a restart drops it even if deleting it below fails.
		const priorFile = previous?.durable === true ? token : previous?.standInFile;
		const next = this.mintSync(kind, payload, priorFile ?? token, token);
		if (token !== undefined && token !== next) {
			// The mint's TTL sweep may have expired the previous turn: its file is then that miss, which stays.
			const swept = this.missMap(kind).get(token)?.miss.error === 'step-expired';
			this.map(kind).delete(token);
			const nextEntry = this.map(kind).get(next);
			if (!swept && priorFile !== undefined && nextEntry !== undefined) {
				// The prior file goes only once the replacement has its own; until then the earlier turn stays resumable after a restart.
				if (nextEntry.durable === true) {
					if (!this.removeFile(kind, priorFile)) (nextEntry.leftovers ??= []).push(priorFile);
				} else nextEntry.standInFile = priorFile;
			}
			if (nextEntry !== undefined) this.carryLeftovers(kind, next, nextEntry, previous?.leftovers);
		}
		return next;
	}

	async release(kind: StepKind, token: string): Promise<void> {
		assertNoSessionPersistence();
		const entry = this.map(kind).get(token);
		if (entry === undefined) return;
		this.map(kind).delete(token);
		this.recordFinished(kind, token, entry);
	}

	listLocal<P>(kind: StepKind): readonly StepStateEntry<P>[] {
		const now = this.now();
		const { ttlMs } = LIFECYCLES[kind];
		return [...this.map(kind).entries()]
			.filter(([, e]) => now - e.touchedAt <= ttlMs)
			.sort((a, b) => b[1].touchedAt - a[1].touchedAt || b[1].createdAt - a[1].createdAt)
			.map(([token, e]) => ({ token, kind, payload: structuredClone(e.payload) as P, touchedAt: e.touchedAt }));
	}
	async clearForTests(kind: StepKind): Promise<void> { assertNoSessionPersistence(); this.map(kind).clear(); this.missMap(kind).clear(); }
	async sizeForTests(kind: StepKind): Promise<number> { assertNoSessionPersistence(); return this.map(kind).size; }

	private map(kind: StepKind): Map<string, Entry> {
		const m = this.stores.get(kind);
		if (m === undefined) throw new Error(`unknown step kind '${String(kind)}'`);
		return m;
	}

	private missMap(kind: StepKind): Map<string, MissRecord> {
		const m = this.misses.get(kind);
		if (m === undefined) throw new Error(`unknown step kind '${String(kind)}'`);
		return m;
	}

	/**
	 * Rewrites a leaving run's file as its miss. When that fails the file is deleted instead, so a finished or
	 * expired run (or a used single-use token) never comes back as active after a restart.
	 */
	private writeMissOrRemove(kind: StepKind, token: string, file: DurableStepFile): void {
		if (this.writeFile(kind, token, file)) return;
		this.removeFile(kind, token);
	}

	/**
	 * Loads <durableDir>/<kind>/ at construction: removes '.tmp-' leftovers, drops files another file supersedes
	 * (no miss record), loads live entries, rewrites active entries past the TTL as expired, loads finished and
	 * expired files as miss records (aged from the file's modification time), then prunes. A file that cannot be
	 * read, parsed or matched to its name and kind is skipped with a warning and left in place. A missing
	 * directory loads nothing.
	 */
	private reload(kind: StepKind): void {
		const dir = join(this.durableDir!, kind);
		let names: string[];
		try { names = readdirSync(dir); }
		catch (e) {
			if ((e as NodeJS.ErrnoException).code !== 'ENOENT') log.warn({ kind, path: dir, err: (e as Error).message }, 'step-state: could not read the entry directory; nothing loaded');
			return;
		}
		const loaded: { token: string; file: DurableStepFile; mtime: number }[] = [];
		for (const name of names) {
			const path = join(dir, name);
			if (name.startsWith(DURABLE_TEMP_PREFIX)) {
				try { rmSync(path, { force: true }); } catch (e) { log.warn({ kind, path, err: (e as Error).message }, 'step-state: could not remove a leftover temp file'); }
				continue;
			}
			if (!name.endsWith('.json')) continue;
			const token = name.slice(0, -'.json'.length);
			try {
				const file = JSON.parse(readFileSync(path, 'utf8')) as unknown;
				const problem = durableFileProblem(file, kind, token);
				if (problem !== undefined) { log.warn({ kind, path, problem }, 'step-state: skipped an entry file'); continue; }
				loaded.push({ token, file: file as DurableStepFile, mtime: statSync(path).mtimeMs });
			} catch (e) {
				log.warn({ kind, path, err: (e as Error).message }, 'step-state: skipped an unreadable entry file');
			}
		}
		const superseded = new Set(loaded.flatMap(l => [...(l.file.supersedes !== undefined ? [l.file.supersedes] : []), ...(l.file.leftovers ?? [])]));
		const { ttlMs } = LIFECYCLES[kind];
		const now = this.now();
		const store = this.map(kind);
		const records = this.missMap(kind);
		const misses: { token: string; record: MissRecord }[] = [];
		for (const { token, file, mtime } of loaded.sort((a, b) => Date.parse(a.file.entry.touchedAt) - Date.parse(b.file.entry.touchedAt))) {
			if (superseded.has(token)) { this.removeFile(kind, token); continue; }
			const { entry } = file;
			const touchedAt = Date.parse(entry.touchedAt);
			if (entry.status === 'finished') {
				misses.push({ token, record: { miss: { error: 'step-finished', token }, at: mtime } });
			} else if (now - touchedAt > ttlMs) {
				// An active file past the TTL is expired. Only a sweep writes one with no payload after its TTL had
				// passed; anything else (a payload, or a file written within the TTL of its touchedAt) aged while the
				// daemon was down, so it is rewritten as expired and its record starts now.
				const miss: StepLookupMiss = { error: 'step-expired', token, touchedAt: new Date(touchedAt).toISOString() };
				const agedWhileDown = entry.payload !== null || mtime - touchedAt <= ttlMs;
				misses.push({ token, record: { miss, at: agedWhileDown ? now : mtime } });
				// It keeps the token it supersedes, so a replaced turn whose delete failed stays dropped.
				if (agedWhileDown) this.writeMissOrRemove(kind, token, { format: DURABLE_FORMAT, entry: { ...entry, payload: null }, ...(file.supersedes !== undefined ? { supersedes: file.supersedes } : {}), ...(file.leftovers !== undefined ? { leftovers: file.leftovers } : {}) });
			} else {
				store.set(token, { payload: entry.payload, createdAt: touchedAt, touchedAt, durable: true, persistedTouch: touchedAt, ...(file.supersedes !== undefined ? { supersedes: file.supersedes } : {}), ...(file.leftovers !== undefined ? { leftovers: [...file.leftovers] } : {}) });
			}
		}
		for (const { token, record } of misses.sort((a, b) => a.record.at - b.record.at)) records.set(token, record);
		this.pruneMisses(kind);
		if (store.size > 0 || records.size > 0) log.info({ kind, live: store.size, misses: records.size }, 'step-state: reloaded durable entries');
	}

	/**
	 * Retries deleting the files of earlier turns that could not be deleted, and keeps the ones that still fail on
	 * the new turn: its file names them, so a restart drops them rather than loading an old turn back as live.
	 */
	private carryLeftovers(kind: StepKind, token: string, entry: Entry, inherited: readonly string[] | undefined): void {
		const still = (inherited ?? []).filter(t => !this.removeFile(kind, t));
		const leftovers = [...(entry.leftovers ?? []), ...still];
		if (leftovers.length === 0) return;
		entry.leftovers = leftovers;
		if (entry.durable === true) this.writeFile(kind, token, this.activeFile(kind, token, entry));
	}

	/** A run that leaves without a file of its own takes the earlier turn's stand-in file with it. */
	private dropStandIn(kind: StepKind, entry: Entry): void {
		if (entry.standInFile === undefined) return;
		this.removeFile(kind, entry.standInFile);
		entry.standInFile = undefined;
	}

	private activeFile(kind: StepKind, token: string, entry: Entry): DurableStepFile {
		return {
			format: DURABLE_FORMAT,
			entry: this.durableEntry(kind, token, entry, 'active', entry.payload),
			...(entry.supersedes !== undefined ? { supersedes: entry.supersedes } : {}),
			...(entry.leftovers !== undefined && entry.leftovers.length > 0 ? { leftovers: [...entry.leftovers] } : {}),
		};
	}

	/**
	 * A leaving run's file: no payload, and still naming the token it supersedes, so a replaced turn whose delete
	 * failed is dropped at reload rather than loaded back as live once this run has finished or expired.
	 */
	private missFile(kind: StepKind, token: string, entry: Entry, status: 'active' | 'finished'): DurableStepFile {
		return {
			format: DURABLE_FORMAT,
			entry: this.durableEntry(kind, token, entry, status, null),
			...(entry.supersedes !== undefined ? { supersedes: entry.supersedes } : {}),
			...(entry.leftovers !== undefined && entry.leftovers.length > 0 ? { leftovers: [...entry.leftovers] } : {}),
		};
	}

	private durableEntry(kind: StepKind, token: string, entry: Entry, status: 'active' | 'finished', payload: unknown): DurableStepEntry {
		return { kind, token, touchedAt: new Date(entry.touchedAt).toISOString(), status, payload };
	}

	/** Writes <dir>/<kind>/<token>.json by temp file, fsync and rename; false (logged) when there is no directory or the write failed. */
	private writeFile(kind: StepKind, token: string, file: DurableStepFile): boolean {
		if (this.durableDir === undefined) return false;
		const dir = join(this.durableDir, kind);
		const temp = join(dir, `${DURABLE_TEMP_PREFIX}${token}-${process.pid}-${++this.tempSeq}`);
		try {
			mkdirSync(dir, { recursive: true, mode: 0o700 });
			const fd = openSync(temp, 'w', 0o600);
			try { writeFileSync(fd, JSON.stringify(file)); fsyncSync(fd); } finally { closeSync(fd); }
			renameSync(temp, join(dir, `${token}.json`));
		} catch (e) {
			try { rmSync(temp, { force: true }); } catch { /* the temp file is removed at the next reload */ }
			const err = e as NodeJS.ErrnoException;
			log.error({ kind, token, errno: err.code ?? err.message }, 'step-state: entry file write failed; the run is held in memory only and will not survive a daemon restart');
			return false;
		}
		// The file is in place from here on: a failure to sync the directory only weakens the rename's durability across a power loss.
		try {
			const dirFd = openSync(dir, 'r');
			try { fsyncSync(dirFd); } finally { closeSync(dirFd); }
		} catch (e) {
			log.warn({ kind, token, err: (e as Error).message }, 'step-state: could not sync the entry directory after a write');
		}
		return true;
	}

	/** Deletes <dir>/<kind>/<token>.json; false (logged) when the delete failed. */
	private removeFile(kind: StepKind, token: string): boolean {
		if (this.durableDir === undefined) return true;
		try { rmSync(join(this.durableDir, kind, `${token}.json`), { force: true }); return true; }
		catch (e) { log.error({ kind, token, err: (e as Error).message }, 'step-state: could not delete an entry file; the run\'s next file names it so a restart drops it'); return false; }
	}

	private missFor(kind: StepKind, token: string): StepLookupMiss | undefined {
		const record = this.missMap(kind).get(token);
		if (record === undefined) return undefined;
		if (this.now() - record.at > MISS_RETENTION_MS) { this.missMap(kind).delete(token); return undefined; }
		return { ...record.miss };
	}

	private recordFinished(kind: StepKind, token: string, entry: Entry): void {
		this.recordMiss(kind, { error: 'step-finished', token });
		this.dropStandIn(kind, entry);
		if (entry.durable === true) this.writeMissOrRemove(kind, token, this.missFile(kind, token, entry, 'finished'));
	}

	private recordExpired(kind: StepKind, token: string, entry: Entry): StepLookupMiss {
		const miss: StepLookupMiss = { error: 'step-expired', token, touchedAt: new Date(entry.touchedAt).toISOString() };
		this.recordMiss(kind, miss);
		this.dropStandIn(kind, entry);
		// An expired entry keeps status 'active' with no payload: its touchedAt is past the TTL, so reload reads it as expired.
		if (entry.durable === true) this.writeMissOrRemove(kind, token, this.missFile(kind, token, entry, 'active'));
		return { ...miss };
	}

	private recordMiss(kind: StepKind, miss: StepLookupMiss): void {
		const records = this.missMap(kind);
		records.delete(miss.token);
		records.set(miss.token, { miss, at: this.now() });
		this.pruneMisses(kind);
	}

	/** Drops miss records past their retention, then the oldest beyond the per-kind cap (insertion order is age order). */
	private pruneMisses(kind: StepKind): void {
		const records = this.missMap(kind);
		const now = this.now();
		for (const [token, r] of records) if (now - r.at > MISS_RETENTION_MS) { records.delete(token); this.removeFile(kind, token); }
		while (records.size > MAX_MISS_RECORDS) {
			const oldest = records.keys().next();
			if (oldest.done === true) break;
			records.delete(oldest.value);
			this.removeFile(kind, oldest.value);
		}
	}

	private mintSync(kind: StepKind, payload: unknown, supersedes?: string | undefined, replacing?: string | undefined): string {
		const copied = structuredClone(payload);
		const store = this.map(kind);
		const { maxEntries, ttlMs } = LIFECYCLES[kind];
		const now = this.now();
		for (const [k, v] of store) if (now - v.touchedAt > ttlMs) { store.delete(k); this.recordExpired(kind, k, v); }
		this.pruneMisses(kind);
		if (store.size >= maxEntries) {
			const oldest = [...store.entries()].sort((a, b) => a[1].touchedAt - b[1].touchedAt);
			while (store.size >= maxEntries && oldest.length > 0) {
				const [evicted, e] = oldest.shift()!;
				store.delete(evicted);
				// The turn being replaced keeps its file (or stand-in) until update knows whether the replacement was written.
				if (evicted === replacing) continue;
				if (e.durable === true) this.removeFile(kind, evicted);
				this.dropStandIn(kind, e);
			}
		}
		if (store.size >= maxEntries) throw new Error('step-state capacity exceeded');
		const token = mintToken();
		const entry: Entry = { payload: copied, createdAt: now, touchedAt: now, ...(supersedes !== undefined ? { supersedes } : {}) };
		store.set(token, entry);
		if (this.durableDir !== undefined) {
			const unsafe = firstJsonUnsafePath(copied);
			if (unsafe !== undefined) {
				log.warn({ kind, path: unsafe }, 'step-state: payload is not JSON-safe; the run is held in memory only and will not survive a daemon restart');
			} else if (this.writeFile(kind, token, this.activeFile(kind, token, entry))) {
				entry.durable = true;
				entry.persistedTouch = now;
			}
		}
		if (store.size >= maxEntries / 2) log.warn({ kind, size: store.size, cap: maxEntries }, 'step-state store: entries approaching cap');
		return token;
	}
}

// ---------------------------------------------------------------------------
// Hub bindings
// ---------------------------------------------------------------------------

/** The main thread's hub services for the step-state store. */
export function stepStateHubHandlers(store: SharedStepStateStore, _assertOwner?: (owner: string) => void): HubHandlers {
	type A = { kind: StepKind; token?: string | undefined; payload?: unknown | undefined };
	return {
		'step.mint':    a => store.mint((a as A).kind, (a as A).payload),
		'step.read':    a => store.read((a as A).kind, (a as A).token!),
		'step.take':    a => store.take((a as A).kind, (a as A).token!),
		'step.update':  a => store.update((a as A).kind, (a as A).token, (a as A).payload),
		'step.release': a => store.release((a as A).kind, (a as A).token!),
		'step.clear':   a => store.clearForTests((a as A).kind),
		'step.size':    a => store.sizeForTests((a as A).kind),
	};
}

/** A worker's view of the step-state store, one hub request per call. */
export class HubStepStateStore implements SharedStepStateStore {
	constructor(private readonly hub: HubClient, _ownerContext?: () => string) {}

	lifecycle(kind: StepKind): StepLifecycle { return LIFECYCLES[kind]; }
	mint<P>(kind: StepKind, payload: P): Promise<string> { assertNoSessionPersistence(); return this.hub.request('step.mint', { kind, payload }); }
	read<P>(kind: StepKind, token: string): Promise<StepStateEntry<P> | StepLookupMiss | undefined> { assertNoSessionPersistence(); return this.hub.request('step.read', { kind, token }); }
	take<P>(kind: StepKind, token: string): Promise<StepStateEntry<P> | StepLookupMiss | undefined> { assertNoSessionPersistence(); return this.hub.request('step.take', { kind, token }); }
	update<P>(kind: StepKind, token: string | undefined, payload: P): Promise<string> { assertNoSessionPersistence(); return this.hub.request('step.update', { kind, token, payload }); }
	release(kind: StepKind, token: string): Promise<void> { assertNoSessionPersistence(); return this.hub.request('step.release', { kind, token }); }
	listLocal<P>(_kind: StepKind): readonly StepStateEntry<P>[] { throw new Error('step-state entries are listed on the main thread only'); }
	clearForTests(kind: StepKind): Promise<void> { assertNoSessionPersistence(); return this.hub.request('step.clear', { kind }); }
	sizeForTests(kind: StepKind): Promise<number> { assertNoSessionPersistence(); return this.hub.request('step.size', { kind }); }
}

// ---------------------------------------------------------------------------
// Process singleton
// ---------------------------------------------------------------------------

let _store: SharedStepStateStore | null = null;

/** This thread's step-state store: the local one on the main thread, a hub client in a worker once installed. */
export function getStepStateStore(): SharedStepStateStore {
	if (_store === null) _store = new LocalStepStateStore();
	return _store;
}

/** Use `store` as this thread's step-state store (a worker installs a HubStepStateStore). */
export function installStepStateStore(store: SharedStepStateStore): void {
	_store = store;
}

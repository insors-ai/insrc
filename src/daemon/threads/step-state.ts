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
 */

import { assertNoSessionPersistence } from '../../shared/connection-persistence.js';
import { randomBytes } from 'node:crypto';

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

interface Entry { payload: unknown; readonly createdAt: number; touchedAt: number; }
interface MissRecord { readonly miss: StepLookupMiss; readonly at: number; }

function mintToken(): string {
	return randomBytes(16).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}

/** The store itself; lives on the main thread. */
export class LocalStepStateStore implements SharedStepStateStore {
	private readonly stores = new Map<StepKind, Map<string, Entry>>(STEP_KINDS.map(k => [k, new Map()]));
	private readonly misses = new Map<StepKind, Map<string, MissRecord>>(STEP_KINDS.map(k => [k, new Map()]));

	constructor(private readonly now: () => number = () => Date.now(), _assertOwner?: (owner: string) => void) {}

	lifecycle(kind: StepKind): StepLifecycle { return LIFECYCLES[kind]; }

	async mint<P>(kind: StepKind, payload: P): Promise<string> { assertNoSessionPersistence(); return this.mintSync(kind, payload); }

	async read<P>(kind: StepKind, token: string): Promise<StepStateEntry<P> | StepLookupMiss | undefined> {
		assertNoSessionPersistence();
		const entry = this.map(kind).get(token);
		if (entry === undefined) return this.missFor(kind, token);
		entry.touchedAt = this.now();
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
		this.recordFinished(kind, token);
		return { token, kind, payload: structuredClone(entry.payload) as P, touchedAt: entry.touchedAt };
	}

	async update<P>(kind: StepKind, token: string | undefined, payload: P): Promise<string> {
		assertNoSessionPersistence();

		const next = this.mintSync(kind, payload);
		if (token !== undefined && token !== next) this.map(kind).delete(token);
		return next;
	}

	async release(kind: StepKind, token: string): Promise<void> {
		assertNoSessionPersistence();
		if (this.map(kind).delete(token)) this.recordFinished(kind, token);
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

	private missFor(kind: StepKind, token: string): StepLookupMiss | undefined {
		const record = this.missMap(kind).get(token);
		if (record === undefined) return undefined;
		if (this.now() - record.at > MISS_RETENTION_MS) { this.missMap(kind).delete(token); return undefined; }
		return { ...record.miss };
	}

	private recordFinished(kind: StepKind, token: string): void {
		this.recordMiss(kind, { error: 'step-finished', token });
	}

	private recordExpired(kind: StepKind, token: string, entry: Entry): StepLookupMiss {
		const miss: StepLookupMiss = { error: 'step-expired', token, touchedAt: new Date(entry.touchedAt).toISOString() };
		this.recordMiss(kind, miss);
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
		for (const [token, r] of records) if (now - r.at > MISS_RETENTION_MS) records.delete(token);
		while (records.size > MAX_MISS_RECORDS) {
			const oldest = records.keys().next();
			if (oldest.done === true) break;
			records.delete(oldest.value);
		}
	}

	private mintSync(kind: StepKind, payload: unknown): string {
		const copied = structuredClone(payload);
		const store = this.map(kind);
		const { maxEntries, ttlMs } = LIFECYCLES[kind];
		const now = this.now();
		for (const [k, v] of store) if (now - v.touchedAt > ttlMs) { store.delete(k); this.recordExpired(kind, k, v); }
		this.pruneMisses(kind);
		if (store.size >= maxEntries) {
			const oldest = [...store.entries()].sort((a, b) => a[1].touchedAt - b[1].touchedAt);
			while (store.size >= maxEntries && oldest.length > 0) store.delete(oldest.shift()![0]);
		}
		if (store.size >= maxEntries) throw new Error('step-state capacity exceeded');
		const token = mintToken();
		store.set(token, { payload: copied, createdAt: now, touchedAt: now });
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

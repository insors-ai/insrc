/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Parent side of `store-child.ts` (Epic c2ba6fa6, Story s4): spawn a process
 * that holds a graph store, send it commands, read its answers, and end it.
 * Every child is ended by SIGKILL, never asked to exit: a process whose store
 * has lost its locks hangs in the library's exit hook.
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { createInterface } from 'node:readline';
import { join } from 'node:path';

import type { StoreChildCommand, StoreChildReply } from './store-child.js';



// Mirrors the constant in store-child.ts; importing it would run the child's module.
const REPLY_PREFIX = '@@store-child ';

export interface StoreChild {
	readonly pid: number;
	/** Send one command and wait for its answer; rejects after `timeoutMs`
	 *  (a broken process may block for ever) or when the child dies first. */
	send(cmd: StoreChildCommand, timeoutMs?: number): Promise<StoreChildReply>;
	/** End the child by SIGKILL and wait until it is gone. */
	kill(): Promise<void>;
	/** Settles when the child is gone, however it ended. */
	readonly exited: Promise<{ code: number | null; signal: NodeJS.Signals | null }>;
}

interface StoreChildOptions {
	raw?: boolean | undefined;
	env?: NodeJS.ProcessEnv | undefined;
	readinessMs?: number | undefined;
	replyMs?: number | undefined;
}

const live = new Set<ChildProcess>();

/** End every child this module started. Call from the test file's `after`. */
export function killAllStoreChildren(): void {
	for (const c of live) { try { c.kill('SIGKILL'); } catch { /* gone */ } }
	live.clear();
}

/** `raw` — open the path with the library directly, not through the store
 *  module, so that the process has never read from the store. */
export async function spawnStoreChild(storePath: string, opts: StoreChildOptions = {}): Promise<StoreChild> {
	const env = opts.env ?? {};
	const shimRoot = mkdtempSync(join(tmpdir(), 'insrc-store-child-'));
	mkdirSync(join(shimRoot, 'daemon'));
	const entry = join(shimRoot, 'daemon/index.js');
	writeFileSync(entry, `process.argv = [process.argv[0], process.argv[1], ${JSON.stringify(storePath)}, ...${JSON.stringify(opts.raw ? ['raw'] : [])}]; import(${JSON.stringify(new URL('./store-child.ts', import.meta.url).href)});`);
	const child = spawn(process.execPath, ['--import', 'tsx/esm', entry], {
		stdio: ['pipe', 'pipe', 'inherit'],
		env: { ...process.env, ...env },
	});
	live.add(child);

	const waiting: Array<{ resolve: (r: StoreChildReply) => void; reject: (e: Error) => void }> = [];
	const unclaimed: StoreChildReply[] = [];
	let gone: Error | undefined;

	createInterface({ input: child.stdout! }).on('line', line => {
		if (!line.startsWith(REPLY_PREFIX)) return;   // log output
		const r = JSON.parse(line.slice(REPLY_PREFIX.length)) as StoreChildReply;
		const w = waiting.shift();
		if (w !== undefined) w.resolve(r); else unclaimed.push(r);
	});
	const exited = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>(res => child.once('exit', (code, signal) => {
		live.delete(child);
		rmSync(shimRoot, { recursive: true, force: true });
		gone = new Error(`store child exited (code ${code}, signal ${signal})`);
		for (const w of waiting.splice(0)) w.reject(gone);
		res({ code, signal });
	}));

	function next(timeoutMs: number): Promise<StoreChildReply> {
		const ready = unclaimed.shift();
		if (ready !== undefined) return Promise.resolve(ready);
		if (gone !== undefined) return Promise.reject(gone);
		return new Promise<StoreChildReply>((resolve, reject) => {
			const entry = {
				resolve: (r: StoreChildReply) => { clearTimeout(timer); resolve(r); },
				reject:  (e: Error) => { clearTimeout(timer); reject(e); },
			};
			const timer = setTimeout(() => {
				const i = waiting.indexOf(entry);
				if (i >= 0) waiting.splice(i, 1);
				reject(new Error(`store child gave no answer within ${timeoutMs} ms`));
			}, timeoutMs);
			waiting.push(entry);
		});
	}

	const ready = await next(opts.readinessMs ?? 30_000);
	if (!ready.ok) throw new Error(`store child failed to start: ${ready.message}`);

	return {
		pid: child.pid ?? -1,
		send(cmd, timeoutMs = opts.replyMs ?? 15_000) {
			child.stdin!.write(`${JSON.stringify(cmd)}\n`);
			return next(timeoutMs);
		},
		async kill() {
			try { child.kill('SIGKILL'); } catch { /* gone */ }
			await exited;
		},
		exited,
	};
}

/**
 * The sequence that removes a process's locks: process A opens the store and
 * writes; A opens and closes a second descriptor on the lock file (unless
 * `touchLockFile` is false, the control case); process B opens, writes and
 * closes. `raw` — both open the path with the library directly, so A has never
 * read. `env` — extra environment for A (a temporary HOME, for a test that
 * starts the request server in it). Returns A, still running; B is gone.
 */
export async function runLockLossSequence(storePath: string, opts: StoreChildOptions & { touchLockFile?: boolean } = {}): Promise<StoreChild> {
	const { touchLockFile, env, ...childOptions } = opts;
	const must = async (child: StoreChild, cmd: StoreChildCommand): Promise<void> => {
		const r = await child.send(cmd);
		if (!r.ok) throw new Error(`${cmd.op} failed: ${r.message}`);
	};
	const a = await spawnStoreChild(storePath, { ...childOptions, env });
	await must(a, { op: 'open' });
	await must(a, { op: 'put', key: 'a' });
	if (touchLockFile !== false) await must(a, { op: 'touch-lock-file' });

	const b = await spawnStoreChild(storePath, childOptions);
	await must(b, { op: 'open' });
	await must(b, { op: 'put', key: 'b' });
	await must(b, { op: 'close' });
	await b.kill();
	return a;
}

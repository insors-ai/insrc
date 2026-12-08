/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Starting the daemon's workers (Epic 86197ac6, Story s2): a worker script
 * next to this module, a channel from ThreadServices, and, once the worker
 * says it is ready, its registration as the target for its class and its
 * channel attached to the router.
 *
 * From its creation, every worker's exit is followed by the reclaim of the
 * named locks it held (watchWorker) and then of its store-guard permits.
 */

import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import type { MessagePort } from 'node:worker_threads';

import { getStoreGuard } from '../../db/store-guard.js';
import type { StoreId } from '../../db/store-guard.js';
import { watchWorker } from '../../shared/locks/lock-manager.js';
import type { LockInfo } from '../../shared/locks/lock-manager.js';
import type { MethodClass } from './channel.js';
import type { ThreadServices } from './main-services.js';
import type { Router } from './router.js';
import { observeWslPresence } from '../../shared/wsl-environment.js';
import { requireWslEntry } from '../../shared/wsl-entry-admission.js';
import { PATHS } from '../../shared/paths.js';
import { resolve } from 'node:path';

/** The worker script `name` beside this module: the compiled .js, or the .ts when run from source. */
export function workerScript(name: string): URL {
	const js = new URL(`./${name}.js`, import.meta.url);
	return existsSync(fileURLToPath(js)) ? js : new URL(`./${name}.ts`, import.meta.url);
}

export interface StartedWorker {
	readonly worker: Worker;
	readonly threadId: number;
	/** The main thread's end of the worker's channel (requests, hub, pushes). */
	readonly port: MessagePort;
	/** Settles after the worker exited and its locks and store-guard permits were reclaimed. */
	readonly reclaimed: Promise<Reclaimed>;
	/** Stop serving the worker's hub and close its channel (after it exited). */
	disconnect(): void;
}

/** What was reclaimed from a worker that exited. */
export interface Reclaimed {
	readonly locks: readonly LockInfo[];
	readonly stores: { readonly released: readonly StoreId[]; readonly unhealthy: readonly StoreId[] };
}

/** Observes each worker as it is created, before it is ready (the supervisor's shutdown terminates it). */
export type OnWorkerCreated = (worker: Worker, reclaimed: Promise<Reclaimed>) => void;

/**
 * Start a worker of `cls` from `script`; resolves once it is ready, registered
 * and attached. Rejects when it exits or fails before it is ready.
 */
export async function startClassWorker(services: ThreadServices, router: Router, cls: MethodClass, script: string, extra?: WorkerExtra, onCreated?: OnWorkerCreated): Promise<StartedWorker> {
	const started = await startWorker(services, cls, script, extra, onCreated);
	services.registry.register({ threadId: started.threadId, cls });
	router.attach(started.threadId, started.port);
	return started;
}

/** Extra workerData for a worker (and the ports in it, which are transferred). */
export interface WorkerExtra {
	readonly workerData: Record<string, unknown>;
	readonly transferList: MessagePort[];
}

/** Start a worker from `script` and resolve once it is ready; `name` is for errors. Not registered as a request target. */
let wslWorkerStart: Promise<unknown> = Promise.resolve();
let wslWorkerStartsStopped = false;
/** Shutdown fences queued WSL starts before waiting for existing workers. */
export function stopWslWorkerStarts(): void { wslWorkerStartsStopped = true; }
export function startWorker(services: ThreadServices, name: string, script: string, extra?: WorkerExtra, onCreated?: OnWorkerCreated): Promise<StartedWorker> {
	const presence = observeWslPresence();
	if (presence === 'native-linux' || presence === 'other-platform') return createWorker(services, name, script, extra, onCreated);
	// Existing floor guards fail closed on contention. Serialize this daemon's
	// worker admission through readiness instead of racing its own floor owner.
	const started = wslWorkerStart.then(async () => {
		if (wslWorkerStartsStopped) throw new Error('WSL daemon is stopping');
		await requireWslEntry(resolve(fileURLToPath(new URL('../../..', import.meta.url))), PATHS.insrc);
		if (wslWorkerStartsStopped) throw new Error('WSL daemon is stopping');
		return createWorker(services, name, script, extra, onCreated, true);
	});
	wslWorkerStart = started.then(() => undefined, () => undefined);
	return started;
}

function createWorker(services: ThreadServices, name: string, script: string, extra?: WorkerExtra, onCreated?: OnWorkerCreated, wsl = false): Promise<StartedWorker> {
	const requested = workerScript(script);
	const target = wsl ? workerScript('wsl-entry-worker') : requested;
	if (wsl && (requested.pathname.endsWith('.ts') || target.pathname.endsWith('.ts'))) throw new Error('WSL workers require measured compiled entries before source-loader fallback');
	const source = target.pathname.endsWith('.ts');
	// Node's native TS stripping cannot resolve NodeNext .js imports to .ts.
	// Source-only bootstrap uses the installed development loader without a
	// namespace/query suffix (provider source-attestation uses original URLs).
	const bootstrap = source ? `const {workerData}=require('node:worker_threads');import(${JSON.stringify(import.meta.resolve('tsx/esm/api'))}).then(async({register})=>{register();await import(workerData.__insrcSourceWorker);});` : undefined;
	const conn = services.connectWorker();
	let worker: Worker;
	try { worker = new Worker(bootstrap ?? target, {
		...(source ? { eval: true } : {}),
		workerData: { ...conn.workerData, ...extra?.workerData, ...(source ? { __insrcSourceWorker: target.href } : {}),
			...(wsl ? { __insrcWslWorker: script } : {}) },
		transferList: [...conn.transferList, ...(extra?.transferList ?? [])],
	}); } catch (error) { services.reclaimArtifactWrites(conn.port);conn.disconnect(); throw error; }
	const threadId = worker.threadId;
	const reclaimed = watchWorker(worker).then(async locks => {
  const stores=await getStoreGuard().reclaim(threadId);
  services.reclaimArtifactWrites(conn.port);
  return {locks,stores};
 });
	onCreated?.(worker, reclaimed);
	return new Promise<StartedWorker>((resolve, reject) => {
		// It rejects once the worker exited and was reclaimed, so a retry starts after the reclaim.
		let error: string | undefined;
		const onError = (err: Error): void => { error = err.message; };
		const onExit = (code: number): void => {
			void reclaimed.then(() => {
				conn.disconnect();
				reject(new Error(`the ${name} worker did not start: ${error ?? `it exited with code ${code}`}`));
			});
		};
		worker.on('error', onError);
		worker.once('exit', onExit);
		// Ready at its 'worker-ready', whatever it posted before.
		const onMessage = (m: unknown): void => {
			if (m !== 'worker-ready') return;
			worker.off('message', onMessage);
			worker.off('error', onError);
			worker.off('exit', onExit);
			resolve({ worker, threadId, port: conn.port, reclaimed, disconnect: conn.disconnect });
		};
		worker.on('message', onMessage);
	});
}

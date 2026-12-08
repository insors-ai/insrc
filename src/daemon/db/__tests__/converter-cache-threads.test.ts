/**
 * The converted-file cache across real worker threads that share one lock table (ISSUE 2b7b6839):
 * one thread's cleanup never deletes a copy another is reading. The cache limit is almost nothing,
 * so every cleanup wants to delete everything.
 */
import test, { after, afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { access, mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { Worker } from 'node:worker_threads';
import { PATHS } from '../../../shared/paths.js';
import { createLockBlock, installLockManager, watchWorker } from '../../../shared/locks/lock-manager.js';
import { environment, deferred } from './fixtures/saved-management-fixture.js';
import { fileExecutionPolicy } from '../file-policy.js';
import { savedCacheIdentity, ensureCached, withCacheRead, clearConnectionCache, isCached, _resetForTests, _settleForTests } from '../converter-cache.js';
import type { SavedCacheIdentity } from '../converter-cache.js';
import type { CacheCommand } from './fixtures/cache-lock-worker.js';

const block = createLockBlock();
installLockManager(block);
const previousCap = process.env['INSRC_CONVERTER_CACHE_MB'];
process.env['INSRC_CONVERTER_CACHE_MB'] = '0.000001';
after(() => {
	if (previousCap === undefined)
		delete process.env['INSRC_CONVERTER_CACHE_MB'];
	else
		process.env['INSRC_CONVERTER_CACHE_MB'] = previousCap;
});

type Event = { id: number; event: string; path?: string; message?: string; value?: { path: string; content: string } | null };

class CacheThread {
	private readonly inbox: Event[] = [];
	private waiting: (() => void)[] = [];
	private nextId = 1;
	private constructor(private readonly worker: Worker, readonly reclaimed: Promise<unknown>) {
		worker.on('message', (event: Event) => {
			this.inbox.push(event);
			for (const wake of this.waiting.splice(0))
				wake();
		});
		worker.on('error', error => this.inbox.push({ id: -1, event: 'crashed', message: error.message }));
	}
	static async start(): Promise<CacheThread> {
		const script = new URL('./fixtures/cache-lock-worker.ts', import.meta.url).href;
		// Source workers load through the development loader, as the daemon's own do.
		const bootstrap = `const {workerData}=require('node:worker_threads');import(${JSON.stringify(import.meta.resolve('tsx/esm/api'))}).then(async({register})=>{register();await import(workerData.script);});`;
		const worker = new Worker(bootstrap, { eval: true, workerData: { script, block, insrc: PATHS.insrc } });
		const thread = new CacheThread(worker, watchWorker(worker));
		threads.push(thread);
		await thread.next(0, 'ready');
		return thread;
	}
	send(command: Omit<CacheCommand, 'id'>): number {
		const id = this.nextId++;
		this.worker.postMessage({ ...command, id });
		return id;
	}
	async next(id: number, name: string): Promise<Event> {
		const deadline = Date.now() + 20_000;
		for (;;) {
			const index = this.inbox.findIndex(event => event.id === id || event.id === -1);
			if (index >= 0) {
				const event = this.inbox.splice(index, 1)[0]!;
				assert.equal(event.event, name, event.message);
				return event;
			}
			assert.ok(Date.now() < deadline, `no '${name}' from the cache thread`);
			await new Promise<void>(resolve => {
				const timer = setTimeout(resolve, 100);
				this.waiting.push(() => { clearTimeout(timer); resolve(); });
			});
		}
	}
	async stop(): Promise<void> {
		await this.worker.terminate();
		await this.reclaimed;
	}
}

let threads: CacheThread[] = [];
let env: Awaited<ReturnType<typeof environment>>;
beforeEach(async () => {
	env = await environment();
});
afterEach(async () => {
	for (const thread of threads.splice(0))
		await thread.stop();
	await _settleForTests();
	_resetForTests();
	await env.cleanup();
});

const copy = async (source: string, dest: string) => {
	await writeFile(dest, await readFile(source));
	return { rowCount: 1, durationMs: 0 };
};
async function source(name: string, content = 'x'.repeat(4096)): Promise<SavedCacheIdentity> {
	const root = join(env.directory, name);
	await mkdir(root);
	const path = join(root, 'data.bson');
	await writeFile(path, content);
	const policy = fileExecutionPolicy({ id: name, kind: 'bson', path }, { lookupRoot: root, ownerId: 'owner', revision: 'r', persistence: 'saved-cache' });
	return savedCacheIdentity(policy, path, 'bson');
}
/** A read of another source on this thread; its end forces a cleanup here. */
async function forceCleanup(identity: SavedCacheIdentity): Promise<void> {
	await withCacheRead(async () => {
		(await ensureCached(identity, copy)).release();
	});
	await _settleForTests();
}
const exists = (path: string): Promise<boolean> => access(path).then(() => true, () => false);

test('A copy being read on one worker survives cleanup forced on another, and is removed once the read ends', async () => {
	const held = await source('held'), other = await source('other');
	const reader = await CacheThread.start();
	const read = reader.send({ op: 'read', identity: held });
	const { path } = await reader.next(read, 'reading');
	await forceCleanup(other);
	assert.equal(await exists(path!), true, 'a copy another thread is reading is kept');
	reader.send({ op: 'open-gate', gate: 'read' });
	assert.equal((await reader.next(read, 'done')).value?.content.length, 4096);
	assert.equal(await exists(path!), false, 'the end of the last read removes it');
	assert.equal(await isCached(other), false, 'and what the put-off cleanup left');
});

test('Terminating a worker that is reading releases its hold and cleanup then removes the copy', async () => {
	const held = await source('held'), other = await source('other');
	const reader = await CacheThread.start();
	const read = reader.send({ op: 'read', identity: held });
	const { path } = await reader.next(read, 'reading');
	await forceCleanup(other);
	assert.equal(await exists(path!), true);
	await reader.stop();
	await forceCleanup(other);
	assert.equal(await exists(path!), false);
});

test('Two workers converting the same source at once get the same valid copy', async () => {
	process.env['INSRC_CONVERTER_CACHE_MB'] = '100';
	try {
		const shared = await source('shared');
		const first = await CacheThread.start(), second = await CacheThread.start();
		const a = first.send({ op: 'read', identity: shared, gateConversion: true });
		const b = second.send({ op: 'read', identity: shared, gateConversion: true });
		await first.next(a, 'converting');
		await second.next(b, 'converting');
		first.send({ op: 'open-gate', gate: 'convert' });
		const published = (await first.next(a, 'reading')).path!;
		const before = (await readdir(dirname(published))).sort();
		const inode = (await stat(published)).ino;
		second.send({ op: 'open-gate', gate: 'convert' });
		assert.equal((await second.next(b, 'reading')).path, published);
		assert.deepEqual((await readdir(dirname(published))).sort(), before, 'the second conversion is discarded');
		assert.equal((await stat(published)).ino, inode, 'the copy in use is not replaced');
		assert.equal(await isCached(shared), true);
		first.send({ op: 'open-gate', gate: 'read' });
		second.send({ op: 'open-gate', gate: 'read' });
		assert.equal((await first.next(a, 'done')).value?.content.length, 4096);
		assert.equal((await second.next(b, 'done')).value?.content.length, 4096);
	}
	finally {
		process.env['INSRC_CONVERTER_CACHE_MB'] = '0.000001';
	}
});

test('clearConnectionCache refuses while a read is running', async () => {
	process.env['INSRC_CONVERTER_CACHE_MB'] = '100';
	try {
		const held = await source('held'), other = await source('other');
		(await ensureCached(held, copy)).release();
		const reader = await CacheThread.start();
		const read = reader.send({ op: 'read', identity: other });
		await reader.next(read, 'reading');
		await assert.rejects(clearConnectionCache(held), /busy/, 'another thread is reading');
		assert.equal(await isCached(held), true);
		reader.send({ op: 'open-gate', gate: 'read' });
		await reader.next(read, 'done');
		await withCacheRead(() => assert.rejects(clearConnectionCache(held), /busy/, 'this call chain is reading'));
		await _settleForTests();
		await clearConnectionCache(held);
		assert.equal(await isCached(held), false);
	}
	finally {
		process.env['INSRC_CONVERTER_CACHE_MB'] = '0.000001';
	}
});

test('Cleanup requested from inside a read does not fail and runs after it ends', async () => {
	const held = await source('held');
	const release = deferred();
	let path = '';
	const inside = deferred();
	const read = withCacheRead(async () => {
		// Both ensureCached and the lease's release ask for a cleanup while the read holds the cache.
		const lease = await ensureCached(held, copy);
		path = lease.path;
		lease.release();
		await _settleForTests();
		inside.resolve();
		await release.promise;
		assert.equal(await exists(path), true);
	});
	await inside.promise;
	release.resolve();
	await read;
	await _settleForTests();
	assert.equal(await exists(path), false);
	await assert.rejects(withCacheRead(async () => { throw new Error('statement failed'); }), /statement failed/);
	await forceCleanup(held);
	assert.equal(await isCached(held), false, 'a failed read leaves no hold behind');
});

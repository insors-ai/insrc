/**
 * The converted-file cache across real worker threads that share one lock table (ISSUE 2b7b6839):
 * one thread's cleanup never deletes a copy another is reading. The cache limit is almost nothing,
 * so every cleanup wants to delete everything.
 */
import test, { after, afterEach, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { access, mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { Worker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { DuckDBConnection } from '@duckdb/node-api';
import { serialize } from 'bson';
import { PATHS } from '../../../shared/paths.js';
import { createLockBlock, getLockManager, installLockManager, watchWorker } from '../../../shared/locks/lock-manager.js';
import { environment, deferred } from './fixtures/saved-management-fixture.js';
import { fileExecutionPolicy } from '../file-policy.js';
import { savedCacheIdentity, ensureCached, withCacheRead, clearConnectionCache, isCached, cacheRoot, _resetForTests, _settleForTests } from '../converter-cache.js';
import type { SavedCacheIdentity } from '../converter-cache.js';
import type { CacheCommand } from './fixtures/cache-lock-worker.js';
import '../drivers/duckdb-file.js';
import { getFactory } from '../registry.js';
import { closeDuckDB } from '../duckdb-pool.js';
import { IN_DAEMON_SHARED_METHODS, SHARED_STATE_METHODS } from '../../threads/method-class.js';
import { inventoryProblems, moduleStateInventory } from '../../threads/__tests__/module-state-inventory.js';
import type { StateEntry } from '../../threads/__tests__/module-state-inventory.js';
import type { ConnectionConfig, FileDriver } from '../../../shared/db-driver.js';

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

type Event = { id: number; event: string; path?: string; message?: string; value?: unknown };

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
	assert.equal(((await reader.next(read, 'done')).value as { content: string }).content.length, 4096);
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
		assert.equal(((await first.next(a, 'done')).value as { content: string }).content.length, 4096);
		assert.equal(((await second.next(b, 'done')).value as { content: string }).content.length, 4096);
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

const documents = (count: number) => Buffer.concat(Array.from({ length: count }, (_, id) => serialize({ id, amount: id % 7, at: new Date(Date.UTC(2026, 0, 1) + id * 86_400_000) })));
async function fileDriver(kind: string, name: string, content: Buffer | string, persistence: 'saved-cache' | 'memory-only'): Promise<FileDriver> {
	const root = join(env.directory, name);
	await mkdir(root);
	const path = join(root, 'data.' + kind);
	await writeFile(path, content);
	const config: ConnectionConfig = { id: name, kind, path };
	return await getFactory(kind)!(config, { fileExecutionPolicy: fileExecutionPolicy(config, { lookupRoot: root, ownerId: 'owner', revision: 'r', persistence }) }) as FileDriver;
}

test('A converted-file query on a real driver in one worker returns every row while another worker forces cleanup', async () => {
	const root = join(env.directory, 'query');
	await mkdir(root);
	const path = join(root, 'data.bson');
	await writeFile(path, documents(1002));
	const other = await source('other');
	const reader = await CacheThread.start();
	const query = reader.send({ op: 'query', connection: { root, path } });
	await reader.next(query, 'reading');
	const copies = (await readdir(cacheRoot(), { recursive: true })).filter(name => name.endsWith('.parquet'));
	assert.equal(copies.length, 1);
	const held = join(cacheRoot(), copies[0]!);
	await forceCleanup(other);
	assert.equal(await exists(held), true, 'the copy the query is about to read is kept');
	reader.send({ op: 'open-gate', gate: 'read' });
	assert.equal((await reader.next(query, 'done')).value, 1002);
	assert.equal(await exists(held), false, 'an open or closed driver holds no copy once its read ended');
});

test('Every converted-file operation of the driver reads inside a cache read and holds no lease afterwards', async () => {
	const reads = (): number => getLockManager().query().held.filter(hold => hold.name === 'converter-cache').length;
	const statements: { sql: string; underRead: boolean }[] = [];
	let fail = false;
	const run = DuckDBConnection.prototype.run, readAll = DuckDBConnection.prototype.runAndReadAll;
	const runSpy = mock.method(DuckDBConnection.prototype, 'run', function (this: DuckDBConnection, sql: string, ...args: unknown[]) {
		return /^INSTALL/i.test(sql) ? Promise.reject(new Error('extension installation disabled in this test')) : run.call(this, sql, ...args as []);
	});
	const readSpy = mock.method(DuckDBConnection.prototype, 'runAndReadAll', function (this: DuckDBConnection, sql: string, ...args: unknown[]) {
		statements.push({ sql, underRead: reads() > 0 });
		if (fail && sql.startsWith('SELECT'))
			return Promise.reject(new Error('statement failed'));
		return readAll.call(this, sql, ...args as []);
	});
	const drivers: FileDriver[] = [];
	try {
		const driver = await fileDriver('bson', 'converted', documents(20), 'saved-cache');
		drivers.push(driver);
		const operations: Record<string, () => Promise<unknown>> = {
			describe: () => driver.describe(),
			sample: () => driver.sample!(undefined, { limit: 5 }),
			sampleShape: () => driver.sampleShape!({ limit: 5 }),
			aggregate: () => driver.aggregate!(undefined, { aggregations: [{ column: '*', function: 'count' }] }),
			distinct: () => driver.distinct!(undefined, { column: 'amount', topN: 5 }),
			histogram: () => driver.histogram!(undefined, { column: 'amount', buckets: 4, mode: 'equal-width' }),
			correlationMatrix: () => driver.correlationMatrix!(undefined, { columns: ['id', 'amount'], method: 'pearson' }),
			outliers: () => driver.outliers!(undefined, { column: 'amount', method: 'iqr' }),
			temporalTrend: () => driver.temporalTrend!(undefined, { timestampColumn: 'at', valueColumn: 'amount' }),
		};
		for (const [name, operation] of Object.entries(operations)) {
			statements.length = 0;
			await operation();
			assert.ok(statements.length > 0, name);
			assert.deepEqual(statements.filter(statement => !statement.underRead), [], name);
			assert.equal(reads(), 0, name);
			_resetForTests(); // throws while this thread still holds a lease
			await _settleForTests();
		}
		fail = true;
		await assert.rejects(driver.sample!(undefined, { limit: 5 }), /statement failed/);
		fail = false;
		assert.equal(reads(), 0);
		_resetForTests();
		for (const [kind, name, content, persistence] of [['csv', 'native', 'a,b\n1,2\n', 'saved-cache'], ['bson', 'private', documents(3), 'memory-only']] as const) {
			const other = await fileDriver(kind, name, content, persistence);
			drivers.push(other);
			statements.length = 0;
			assert.equal((await other.sample!(undefined, { limit: 5 })).rows.length > 0, true);
			assert.deepEqual(statements.filter(statement => statement.underRead), [], name + ' takes no cache lock');
		}
	}
	finally {
		for (const driver of drivers)
			await driver.close();
		await closeDuckDB();
		runSpy.mock.restore();
		readSpy.mock.restore();
	}
});

// Only these two files: the whole-repository guard has its own test, with older failures (ISSUE 54faf773).
test('The module-state inventory reports nothing for the converter cache or the file driver', { timeout: 120_000 }, async () => {
	const sites = moduleStateInventory(fileURLToPath(new URL('../../../../', import.meta.url)));
	const fixture = JSON.parse(await readFile(new URL('../../threads/__tests__/fixtures/module-state-inventory.json', import.meta.url), 'utf8')) as Record<string, StateEntry>;
	const routed = new Set([...SHARED_STATE_METHODS, ...IN_DAEMON_SHARED_METHODS]);
	assert.ok(sites.some(site => site.key === 'src/daemon/db/converter-cache.ts#PINS'), 'the scan reaches the cache');
	for (const file of ['src/daemon/db/converter-cache.ts', 'src/daemon/db/drivers/duckdb-file.ts'])
		assert.deepEqual(inventoryProblems(sites, fixture, routed, file), [], file);
});

/** A daemon-like thread over the converted-file cache: joins the shared lock table and takes commands. */
import { readFile, writeFile } from 'node:fs/promises';
import { parentPort, workerData } from 'node:worker_threads';
import { PATHS } from '../../../../shared/paths.js';
import { installLockManager } from '../../../../shared/locks/lock-manager.js';
import { ensureCached, withCacheRead, clearConnectionCache, _settleForTests } from '../../converter-cache.js';
import type { SavedCacheIdentity } from '../../converter-cache.js';
import type { FileDriver } from '../../../../shared/db-driver.js';

const { block, insrc } = workerData as { block: SharedArrayBuffer; insrc: string };
installLockManager(block);
Object.defineProperty(PATHS, 'insrc', { value: insrc, configurable: true });

const port = parentPort!;
const gates = new Map<string, () => void>();
const gate = (name: string): Promise<void> => new Promise(resolve => gates.set(name, resolve));
const copy = async (source: string, dest: string) => {
	await writeFile(dest, await readFile(source));
	return { rowCount: 1, durationMs: 0 };
};

export interface CacheCommand {
	readonly id: number;
	readonly op: 'read' | 'query' | 'open-gate' | 'clear';
	/** For 'query': a bson file under its connection root. */
	readonly connection?: { readonly root: string; readonly path: string };
	readonly identity?: SavedCacheIdentity;
	/** Hold the conversion until the 'convert' gate opens. */
	readonly gateConversion?: boolean;
	readonly gate?: string;
}

/** A count through the real file driver, paused after the copy is resolved and before it is read. */
async function query(command: CacheCommand): Promise<number> {
	const { DuckDBConnection } = await import('@duckdb/node-api');
	await import('../../drivers/duckdb-file.js');
	const { getFactory } = await import('../../registry.js');
	const { closeDuckDB } = await import('../../duckdb-pool.js');
	const { fileExecutionPolicy } = await import('../../file-policy.js');
	const run = DuckDBConnection.prototype.run, read = DuckDBConnection.prototype.runAndReadAll;
	DuckDBConnection.prototype.run = function (sql, ...args) {
		return /^INSTALL/i.test(sql) ? Promise.reject(new Error('extension installation disabled in this test')) : run.call(this, sql, ...args);
	};
	DuckDBConnection.prototype.runAndReadAll = async function (sql, ...args) {
		if (sql.startsWith('SELECT')) {
			const open = gate('read');
			port.postMessage({ id: command.id, event: 'reading' });
			await open;
		}
		return read.call(this, sql, ...args);
	};
	const { root, path } = command.connection!;
	const config = { id: 'query', kind: 'bson', path };
	const driver = await getFactory('bson')!(config, { fileExecutionPolicy: fileExecutionPolicy(config, { lookupRoot: root, ownerId: 'owner', revision: 'r', persistence: 'saved-cache' }) }) as FileDriver;
	try {
		const result = await driver.aggregate!(undefined, { aggregations: [{ column: '*', function: 'count' }] });
		return Number(result.values['*__count']);
	}
	finally {
		await driver.close();
		await closeDuckDB();
		await _settleForTests();
	}
}

async function run(command: CacheCommand): Promise<unknown> {
	if (command.op === 'query')
		return query(command);
	if (command.op === 'open-gate') {
		gates.get(command.gate!)!();
		return null;
	}
	if (command.op === 'clear') {
		await clearConnectionCache(command.identity!);
		return null;
	}
	// A read: resolve the copy, report it, keep reading until the 'read' gate opens, read it again.
	const convert = command.gateConversion
		? async (source: string, dest: string) => {
			const open = gate('convert');
			port.postMessage({ id: command.id, event: 'converting' });
			await open;
			return copy(source, dest);
		}
		: copy;
	const result = await withCacheRead(async () => {
		const lease = await ensureCached(command.identity!, convert);
		try {
			const open = gate('read');
			port.postMessage({ id: command.id, event: 'reading', path: lease.path });
			await open;
			return { path: lease.path, content: await readFile(lease.path, 'utf8') };
		}
		finally {
			lease.release();
		}
	});
	await _settleForTests();
	return result;
}

port.on('message', (command: CacheCommand) => {
	void run(command).then(
		value => port.postMessage({ id: command.id, event: 'done', value }),
		(error: Error) => port.postMessage({ id: command.id, event: 'failed', message: error.message }),
	);
});
port.postMessage({ id: 0, event: 'ready' });

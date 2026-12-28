/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Drive the real repo.add handler over a temporary registry, graph store, repo-config.json and HOME, with a stand-in indexer
 * and build-defaults writer, so a test sees exactly what a client receives (Story e1bfe4a4 s4).
 */

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { buildHandlerRuntime } from '../../handler-runtime.js';
import type { ConversionPreview } from '../../repo-add-conversion.js';
import { closeGraphStore, setGraphStorePath } from '../../../db/graph/store.js';

const untouchable = (name: string): never => new Proxy({}, { get: () => { throw new Error(`${name} touched`); } }) as never;

export async function repoAddOver(repo: string, preview?: ConversionPreview): Promise<{ ok: boolean; conversion: unknown }> {
	const dir = mkdtempSync(join(tmpdir(), 'insrc-repo-add-'));
	setGraphStorePath(join(dir, 'graph.lmdb'));
	const saved = { config: process.env['INSRC_REPO_CONFIG'], home: process.env['HOME'] };
	process.env['INSRC_REPO_CONFIG'] = join(dir, 'repo-config.json');
	process.env['HOME'] = join(dir, 'home');
	try {
		const runtime = buildHandlerRuntime({
			db: undefined as never, configStore: untouchable('configStore'), queue: untouchable('queue'),
			indexer: { addRepo: async () => {} } as never,
			startedAt: 0, shutdown: () => { throw new Error('shutdown called'); }, attachedClients: () => [], understandingService: () => undefined,
			buildDefaultsWriter: async () => {},
			...(preview !== undefined ? { conversionPreview: preview } : {}),
		});
		return await runtime.rpcHandlers['repo.add']!({ path: repo }) as { ok: boolean; conversion: unknown };
	} finally {
		await closeGraphStore();
		for (const [k, v] of [['INSRC_REPO_CONFIG', saved.config], ['HOME', saved.home]] as const) {
			if (v === undefined) delete process.env[k]; else process.env[k] = v;
		}
		rmSync(dir, { recursive: true, force: true });
	}
}

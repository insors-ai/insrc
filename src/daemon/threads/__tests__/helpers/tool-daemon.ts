/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The daemon's threads as they serve tool calls (bugfix 276a059d): the real router and session pool over real
 * session and shared-state workers, with a temporary HOME and a registered git repository that has a local bare
 * remote. A test file imports this before any daemon module, since it sets HOME.
 */

import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const ROOT = realpathSync(mkdtempSync(join(tmpdir(), 'insrc-tool-daemon-')));
process.env['HOME'] = join(ROOT, 'home');
process.env['INSRC_TEST_HOOKS'] = '1';
mkdirSync(process.env['HOME'], { recursive: true });

const { getDb, initDb } = await import('../../../../db/client.js');
const { closeGraphStore, declareLiveStoreOwner } = await import('../../../../db/graph/store.js');
const { closeLanceConn } = await import('../../../../db/lance/conn.js');
const { addRepo } = await import('../../../../db/repos.js');
const { connectionsPath } = await import('../../../db/config.js');
const { directDispatch } = await import('../../../server.js');
const { ThreadServices } = await import('../../main-services.js');
const { methodClasses } = await import('../../method-class.js');
const { Router } = await import('../../router.js');
const { startSessionRouting } = await import('../../session-routing.js');
import type { IpcStreamMessage } from '../../../../shared/types.js';
import type { ToolResult } from '../../../tools/types.js';
import type { MethodClass, SessionId } from '../../channel.js';
import type { DeliverEnvelope, RpcHandlers, StreamHandlers } from '../../../server.js';

/** The registered repository: one commit on `main`, pushed to a bare remote beside it. */
export const REPO = join(ROOT, 'repo');

export function git(...args: string[]): string {
	return execFileSync('git', ['-C', REPO, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

function makeRepo(): void {
	const remote = join(ROOT, 'remote.git');
	execFileSync('git', ['init', '--quiet', '--bare', '--initial-branch=main', remote]);
	execFileSync('git', ['init', '--quiet', '--initial-branch=main', REPO]);
	git('config', 'user.email', 'test@example.invalid');
	git('config', 'user.name', 'Test');
	git('config', 'commit.gpgsign', 'false');
	git('config', 'tag.gpgsign', 'false');
	writeFileSync(join(REPO, 'people.csv'), 'name,age\nann,41\nbo,29\n');
	git('add', 'people.csv');
	git('commit', '--quiet', '-m', 'first');
	git('remote', 'add', 'origin', remote);
	git('push', '--quiet', '-u', 'origin', 'main');
}

export interface Pending {
	/** Every envelope delivered so far. */
	readonly replies: Parameters<DeliverEnvelope>[0][];
	/** Settles at the reply, or at the stream's done or error frame. */
	readonly done: Promise<void>;
	cancel(): void;
}

export async function startToolDaemon(local: { readonly rpc?: RpcHandlers; readonly stream?: StreamHandlers } = {}) {
	makeRepo();
	declareLiveStoreOwner();
	const db = await getDb();
	await initDb(db);
	await addRepo(db, { path: REPO, name: 'repo', addedAt: '2026-01-01T00:00:00.000Z', status: 'ready' });
	const connections = connectionsPath(REPO);
	mkdirSync(dirname(connections), { recursive: true });
	writeFileSync(connections, JSON.stringify({ connections: [{ id: 'people', kind: 'csv', path: 'people.csv' }] }));

	const services = new ThreadServices(() => ({ startedAt: 0, modelState: { status: 'ready' }, installedCommit: '' }));
	const router = new Router({
		// The workers' test-only methods route as session work.
		classOf: m => m.startsWith('test.') ? 'session' : methodClasses.classOf(m), registry: services.registry, routed: new Set<MethodClass>(['session']),
		local: directDispatch(local.rpc ?? {}, local.stream ?? {}),
	});
	const pool = startSessionRouting(services, router, 600_000);

	let nextId = 0;
	const send = (method: string, params: unknown, session: SessionId | undefined, stream: boolean): Pending => {
		const replies: Pending['replies'] = [];
		let finished!: () => void;
		const done = new Promise<void>(r => { finished = r; });
		const cancel = router.forward({ kind: 'request', requestId: `r${++nextId}`, method, params, stream, ...(session === undefined ? {} : { session }) }, envelope => {
			replies.push(envelope);
			if (envelope.kind === 'reply' || ['done', 'error'].includes((envelope.frame as IpcStreamMessage).stream)) finished();
		});
		return { replies, done, cancel };
	};

	/** One request and its result, as `session` (no session: the unattributed worker). */
	const rpc = async <T>(method: string, params: unknown, session?: SessionId): Promise<T> => {
		const call = send(method, params, session, false);
		await call.done;
		const last = call.replies.at(-1)!;
		if (last.kind !== 'reply' || last.error !== undefined) throw new Error(`${method} failed: ${JSON.stringify(last)}`);
		return last.result as T;
	};

	/** tools.call as a client sends it; resolves with the pending call. */
	const callTool = (toolId: string, input: Record<string, unknown>, session?: SessionId): Pending & { result(): Promise<ToolResult> } => {
		const call = send('tools.call', { toolId, input, repoPath: REPO, caller: 'agent', approvalMode: 'auto' }, session, true);
		return {
			...call,
			result: async () => {
				await call.done;
				const last = call.replies.at(-1)!;
				const frame = last.kind === 'frame' ? last.frame as IpcStreamMessage : undefined;
				if (frame?.stream !== 'done') throw new Error(`tools.call ${toolId} failed: ${JSON.stringify(last)}`);
				return (frame.data as { result: ToolResult }).result;
			},
		};
	};

	/**
	 * tools.call sent straight down the shared-state worker's channel. A client's tools.call never goes there (the
	 * router sends it to the client's session worker), but that worker runs tools too.
	 */
	const callToolOnShared = async (toolId: string, input: Record<string, unknown>): Promise<ToolResult> => {
		const { threadId } = await pool.sharedWorker();
		const { port } = pool.liveWorkers().find(w => w.threadId === threadId)!;
		const requestId = `shared-${++nextId}`;
		return await new Promise<ToolResult>((resolve, reject) => {
			const onMessage = (m: { requestId?: string; kind?: string; frame?: IpcStreamMessage }): void => {
				if (m.requestId !== requestId || m.kind !== 'frame') return;
				if (m.frame!.stream !== 'done' && m.frame!.stream !== 'error') return;
				port.off('message', onMessage);
				if (m.frame!.stream === 'done') resolve((m.frame!.data as { result: ToolResult }).result);
				else reject(new Error(`tools.call ${toolId} on the shared-state worker failed: ${JSON.stringify(m.frame)}`));
			};
			port.on('message', onMessage);
			port.postMessage({ kind: 'request', requestId, method: 'tools.call', stream: true, params: { toolId, input, repoPath: REPO, caller: 'agent', approvalMode: 'auto' } });
		});
	};

	const close = async (): Promise<void> => {
		await pool.close();
		await closeLanceConn();
		await closeGraphStore();
		rmSync(ROOT, { recursive: true, force: true });
	};

	return { db, services, router, pool, send, rpc, callTool, callToolOnShared, close };
}

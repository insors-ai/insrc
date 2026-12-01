/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The code-indexing worker (Epic 86197ac6, Story s2): hosts the index queue
 * (both lanes), the watcher and the indexer as the daemon's main thread did,
 * serves every indexing-class method and the indexing port's internal
 * methods, and publishes the index lanes and the store slot (the repositories
 * with their completeness, and the unattributed count) on the status board —
 * before its queue starts and after every change.
 */

import { parentPort, workerData } from 'node:worker_threads';
import type { MessagePort } from 'node:worker_threads';

import { ConfigStore } from '../../config/store.js';
import { getDb } from '../../db/client.js';
import { listRepos } from '../../db/repos.js';
import { cheapTierIgnoreModel } from '../../indexer/ignore-proposal-model.js';
import { IndexerService } from '../../indexer/index.js';
import { onIndexRunsChanged } from '../../indexer/run-record.js';
import type { IndexRunView } from '../../indexer/run-record.js';
import { Watcher } from '../../indexer/watcher.js';
import { getLogger } from '../../shared/logger.js';
import { withBackgroundHold } from '../../shared/locks/maintenance-lock.js';
import type { IndexJob } from '../../shared/types.js';
import { buildHandlerRuntime } from '../handler-runtime.js';
import { IndexQueue } from '../queue.js';
import { unattributedUnwritable, withCompleteness } from '../repo-completeness.js';
import { directDispatch } from '../server.js';
import type { RpcHandlers } from '../server.js';
import { INDEXING_DRAINED, INDEXING_DRAIN_FAILED, INDEXING_PORT, INDEXING_STOP_OP } from './indexing-port.js';
import { MAINTENANCE_RUN_OP } from './main-services.js';
import type { WorkerConnection } from './main-services.js';
import { methodClasses } from './method-class.js';
import { StatusBoardClient } from './status-board.js';
import { runIndexJob, SUMMARY_PORT_OP, SummaryRunner } from './summary-link.js';
import { startDaemonWorker } from './worker-entry.js';
import { serveRequests } from './worker-requests.js';

const log = getLogger('indexing-worker');

/** summaryPort: the channel to the document-summary worker, when there is one; without it summaries run here. */
const init = workerData as WorkerConnection['workerData'] & { readonly summaryPort?: MessagePort | undefined };
const hub = startDaemonWorker(init);
const board = new StatusBoardClient(hub);

const db = await getDb();
const configStore = new ConfigStore(db);
const watcher = new Watcher();
let indexer: IndexerService | undefined;
let summaries: SummaryRunner | undefined;
const queue = new IndexQueue({
	indexingBlock: init.indexingBlock,
	publishLane: (lane, status, sweep) => board.publishLane(lane, status, sweep),
	sweepProgress: () => summaries !== undefined ? summaries.sweepProgress() : indexer?.summarySweepProgress(),
});
const summaryRunner = (port: MessagePort): SummaryRunner => new SummaryRunner(port, () => queue.takeDocSummaryEdit(), () => queue.lanesChanged());
if (init.summaryPort !== undefined) summaries = summaryRunner(init.summaryPort);
// The document-summary worker was replaced: a port to the new one.
hub.onPush(SUMMARY_PORT_OP, port => {
	if (summaries !== undefined) summaries.rebind(port as MessagePort);
	else summaries = summaryRunner(port as MessagePort);
});
// A repository added with no root ignore file gets one from the cheap tier (Epic c2ba6fa6 s6/ac6).
indexer = new IndexerService(db, queue, watcher, configStore, undefined, undefined, cheapTierIgnoreModel());
// The running full indexes, for the under-index refusals answered on other threads.
// A full index's status and completeness change as it starts (status 'indexing',
// then its state unfinished before it counts its files) and as it ends, so the
// store slot is published at each of those steps too, not only after the job.
// The store slot goes out before the runs that follow such a step, so a reader
// who sees a run's figures also sees its repository's new status.
let running = '';
let latest: readonly IndexRunView[] = [];
let storeFirst: Promise<void> | undefined;
onIndexRunsChanged(runs => {
	latest = runs;
	const now = runs.map(r => `${r.repoPath}:${r.filesSelected !== undefined}`).sort().join('\n');
	if (now !== running) {
		running = now;
		const pending = publishStore().then(() => {
			// A newer store publication is still pending: it publishes the runs, after its own status.
			if (storeFirst !== pending) return;
			storeFirst = undefined;
			board.publishIndexRuns(latest);
		});
		storeFirst = pending;
		return;
	}
	if (storeFirst === undefined) board.publishIndexRuns(runs);
});
const service = indexer;

/** Publish the store slot; publishes run one after another, so the board never goes back to an older list. */
let publishing: Promise<void> = Promise.resolve();
function publishStore(): Promise<void> {
	publishing = publishing.then(async () => {
		try {
			// Its reads run under a shared maintenance hold of their own: a publication after a job
			// runs once the job's hold is released, and maintenance must not close the store under it.
			const slot = await withBackgroundHold(async () => ({
				repos: await withCompleteness(await listRepos(db), r => r.path),
				unattributedUnwritable: await unattributedUnwritable(),
			}));
			board.publishStore({ ...slot, publishedAt: Date.now() });
		} catch (err) {
			log.warn({ err: err instanceof Error ? err.message : String(err) }, 'indexing worker: the store slot could not be published');
		}
	});
	return publishing;
}

// The indexing-class methods, as the daemon's handler runtime builds them over this worker's queue and indexer.
const runtime = buildHandlerRuntime({
	db, configStore, queue, indexer: service, startedAt: Date.now(),
	attachedClients: () => [],
	understandingService: () => undefined,
});
const table: RpcHandlers = {};
for (const entry of methodClasses.entries()) {
	if (entry.cls !== 'indexing') continue;
	const handler = runtime.rpcHandlers[entry.method];
	if (handler === undefined) continue;
	// After each one, the registry or the queue may have changed.
	table[entry.method] = async (params) => {
		try { return await handler(params); } finally { void publishStore(); }
	};
}
// Compaction closes the graph environment, which every daemon thread holds
// open: the main thread's maintenance runs it, now (Epic 86197ac6 s2). The
// busy refusal is today's; daemon.compact holds no maintenance lock itself.
table['daemon.compact'] = async () => {
	if (queue.depth > 0 || queue.isProcessing) {
		throw new Error(
			`daemon.compact: indexer is busy (queue=${queue.depth}, ` +
			`processing=${queue.isProcessing}). Wait for indexing to ` +
			`drain before compacting.`,
		);
	}
	return hub.request(MAINTENANCE_RUN_OP, null);
};

// The indexing port: what the main thread and the summary worker ask of this worker.
Object.assign(table, {
	[INDEXING_PORT.enqueue]: async (job: unknown) => { queue.enqueue(job as IndexJob); return { ok: true }; },
	[INDEXING_PORT.codeIndexWorkFor]: async (p: unknown) => queue.codeIndexWorkFor((p as { repoPath: string }).repoPath),
	[INDEXING_PORT.depthForRepo]: async (p: unknown) => queue.depthForRepo((p as { repoPath: string }).repoPath),
	[INDEXING_PORT.addRepo]: async (p: unknown) => { await service.addRepo((p as { repoPath: string }).repoPath); void publishStore(); return { ok: true }; },
	[INDEXING_PORT.removeRepo]: async (p: unknown) => { await service.removeRepo((p as { repoPath: string }).repoPath); void publishStore(); return { ok: true }; },
	[INDEXING_PORT.takeDocSummaryEdit]: async () => queue.takeDocSummaryEdit() ?? null,
} satisfies RpcHandlers);

serveRequests(init.hubPort, directDispatch(table), { beforeTestExit: () => watcher.close() });

// The store slot before the queue starts, so the admin worker's first status has it.
await publishStore();
await service.start(await listRepos(db));
// Each job under the maintenance lock's shared hold (runIndexJob); summary jobs run on the document-summary worker.
const queueDone = queue.start(async job => {
	try { await service.runQueuedJob(job, () => runIndexJob(job, summaries, j => service.processJob(j))); }
	finally { void publishStore(); }
});

// Shutdown: stop the queue and the watcher, and report once both are done.
// The watcher's close is awaited: a native watcher call still running when
// the worker's environment is torn down aborts the whole process.
hub.onPush(INDEXING_STOP_OP, async mode => {
	try {
		service.disposeSubsystemScheduler();
		if (mode === 'drain') {
			await watcher.close();
			queue.drainAndStop();
		} else {
			queue.stop();
			summaries?.stop();
			await watcher.close();
		}
		await queueDone;
		if (mode === 'drain') summaries?.stop();
		parentPort!.postMessage(INDEXING_DRAINED);
	} catch (error) {
		log.warn({ error }, 'could not confirm indexing queue shutdown');
		parentPort!.postMessage(INDEXING_DRAIN_FAILED);
	}
});

parentPort!.postMessage('worker-ready');

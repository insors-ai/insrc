/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Procix Software India. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * One approval exchange for the whole daemon (bugfix 276a059d). The broker lives on the main thread, where the
 * clients that answer are subscribed; a worker asks it over its hub channel.
 *
 *   approval.ask     (hub request)   the ApprovalRequest -> the broker's outcome
 *   approval.cancel  (one way)       { requestId }: the call was given up, close its prompt
 *
 * The worker's end is an ApprovalGate like the broker, and like the broker it never rejects: when the channel
 * fails it answers 'no-client', so the tool does not run. The main thread's end records which channel raised each
 * request, so the requests of a worker that has gone are cancelled with it: as soon as its port closes, whatever
 * else of the worker is still being cleaned up.
 */

import type { MessagePort } from 'node:worker_threads';

import { getLogger } from '../../shared/logger.js';
import type { ApprovalAnswer, ApprovalDenial, ApprovalGate, ApprovalRequest } from '../tools/types.js';
import type { HubClient, HubHandlers } from './channel.js';

const log = getLogger('approval-hub');

export const APPROVAL_ASK_OP = 'approval.ask';
export const APPROVAL_CANCEL_OP = 'approval.cancel';

/**
 * How many finished requests one channel remembers. A cancel can cross its own reply on the way; for a remembered
 * request it is ignored, and so not mistaken for a cancel that is ahead of its request, which is kept.
 */
export const MAX_REMEMBERED_SETTLED = 32;

/** The worker's gate. */
export function hubApprovalGate(hub: Pick<HubClient, 'request' | 'send'>): ApprovalGate {
	return {
		async ask(request: ApprovalRequest, signal?: AbortSignal): Promise<ApprovalAnswer | ApprovalDenial> {
			if (signal?.aborted === true) return 'cancelled';
			const cancel = (): void => {
				try { hub.send(APPROVAL_CANCEL_OP, { requestId: request.requestId }); }
				catch (err) { log.warn({ requestId: request.requestId, err: (err as Error).message }, 'the approval cancel could not be sent'); }
			};
			try {
				// Posted before the listener is added, with nothing awaited between: a cancel never precedes its ask here.
				const outcome = hub.request<ApprovalAnswer | ApprovalDenial>(APPROVAL_ASK_OP, request);
				signal?.addEventListener('abort', cancel, { once: true });
				return await outcome;
			} catch (err) {
				log.warn({ requestId: request.requestId, err: (err as Error).message }, 'the approval could not be asked; denying');
				return 'no-client';
			} finally {
				signal?.removeEventListener('abort', cancel);
			}
		},
	};
}

interface Channel {
	/** The requests this channel is waiting on. */
	readonly waiting: Map<string, AbortController>;
	/** Cancels that were handled before their request. */
	readonly cancelled: Set<string>;
	/** The last requests that finished, oldest first. */
	readonly settled: Set<string>;
}

/** The main thread's end, serving every worker's channel against the daemon's one gate. */
export class ApprovalHubHost {
	private readonly channels = new Map<object, Channel>();
	private readonly reclaimed = new WeakSet<object>();

	constructor(private readonly gate: ApprovalGate) {}

	/** The hub services of one worker's channel; its port identifies it, and closing the port reclaims it. */
	handlers(channel: MessagePort): HubHandlers {
		channel.once('close', () => this.reclaim(channel));
		return {
			[APPROVAL_ASK_OP]: args => this.ask(channel, args as ApprovalRequest),
			[APPROVAL_CANCEL_OP]: args => this.cancel(channel, (args as { requestId: string }).requestId),
		};
	}

	/** The channel's worker has gone: cancel what it was waiting on, which closes those prompts. */
	reclaim(channel: object): void {
		this.reclaimed.add(channel);
		const state = this.channels.get(channel);
		this.channels.delete(channel);
		for (const controller of state?.waiting.values() ?? []) controller.abort();
	}

	private async ask(channel: object, request: ApprovalRequest): Promise<ApprovalAnswer | ApprovalDenial> {
		if (this.reclaimed.has(channel)) return 'cancelled';
		const state = this.channel(channel);
		if (state.cancelled.delete(request.requestId)) return 'cancelled';
		const controller = new AbortController();
		state.waiting.set(request.requestId, controller);
		try { return await this.gate.ask(request, controller.signal); }
		finally {
			state.waiting.delete(request.requestId);
			state.settled.add(request.requestId);
			// A set keeps insertion order, so the first is the oldest.
			if (state.settled.size > MAX_REMEMBERED_SETTLED) state.settled.delete(state.settled.values().next().value!);
		}
	}

	private cancel(channel: object, requestId: string): void {
		if (this.reclaimed.has(channel)) return;
		const state = this.channel(channel);
		const waiting = state.waiting.get(requestId);
		if (waiting !== undefined) waiting.abort();
		else if (!state.settled.has(requestId)) state.cancelled.add(requestId);
	}

	/** Test seam: how many unmatched cancels the channel holds. */
	_unmatchedCancelsForTests(channel: object): number {
		return this.channels.get(channel)?.cancelled.size ?? 0;
	}

	private channel(channel: object): Channel {
		let state = this.channels.get(channel);
		if (state === undefined) this.channels.set(channel, state = { waiting: new Map(), cancelled: new Set(), settled: new Set() });
		return state;
	}
}

/** Explicit S001 doubles or mandatory real-daemon S002 qualification. */
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { createConnection } from 'node:net';
import { openIpcLane } from '../../../../../src/shared/ipc-client.js';
import { createScratchListClient, createScratchListFence } from '../../../chat/scratch-list-client.js';
import { fakeScratchList } from '../../../chat/__tests__/fake-scratch-list.js';
import type { ScratchStore } from '../../../chat/scratch-store.js';
import type { ScratchpadListResult } from '../../../../../src/shared/scratchpad-list.js';
export function nativeScratchListModels(store: ScratchStore, savedQualification: boolean) {
  const fence = createScratchListFence(), calls: { method: string; requestId?: string }[] = [];
  let held: { search: string; claimed: boolean; reached(value: ScratchpadListResult): void; wait: Promise<void>; release(): void } | undefined;
  const holdBrowseReply = (search: string) => {
    assert.ok(savedQualification); assert.equal(held, undefined, 'Only one real reply may be held');
    let reached!: (value: ScratchpadListResult) => void, release!: () => void;
    const result = new Promise<ScratchpadListResult>(resolve => { reached = resolve; });
    const wait = new Promise<void>(resolve => { release = resolve; });
    const current = { search, claimed: false, reached, wait, release }; held = current;
    return { reached: result, release() { if (held === current) held = undefined; release(); } };
  };
  const make = (surface: string) => {
    if (!savedQualification) return { ...fakeScratchList(store), invalidate() {}, dispose() {} };
    const socket = process.env['INSRC_NATIVE_SAVED_SOCKET']; assert.ok(socket, 'S002 qualification requires its owned daemon socket');
    assert.equal(socket, join(process.env['HOME']!, '.insrc', 'daemon.sock'));
    return createScratchListClient({ fence, openLane: options => {
      const lane = openIpcLane({ ...options, connect: () => createConnection(socket) }), rpc = lane.rpc.bind(lane);
      lane.rpc = async <T>(method: string, params?: unknown, requestOptions?: { readonly signal?: AbortSignal | undefined }): Promise<T> => {
        const requestId = params && typeof params === 'object' ? (params as { requestId?: unknown }).requestId : undefined;
        calls.push({ method, ...(typeof requestId === 'string' ? { requestId } : {}) });
        const result = await rpc<T>(method, params, requestOptions);
        const gate = held;
        if (surface === 'browse' && method === 'scratchpad.list.query' && gate && !gate.claimed && (params as { search?: string })?.search === gate.search) {
          // Hold an actual completed wire response, without changing its bytes
          // or bypassing the production client's stale-result checks.
          gate.claimed = true; gate.reached(result as ScratchpadListResult); await gate.wait;
        }
        return result;
      }; return lane;
    } });
  };
  const browse = make('browse'), menu = make('menu'), control = make('control');
  return { fence, calls, browse, menu, control, holdBrowseReply, dispose() { held?.release(); held = undefined; browse.dispose(); menu.dispose(); control.dispose(); } };
}

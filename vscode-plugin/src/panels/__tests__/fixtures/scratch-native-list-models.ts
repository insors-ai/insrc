/** Explicit S001 doubles or mandatory real-daemon S002 qualification. */
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { createConnection } from 'node:net';
import { openIpcLane } from '../../../../../src/shared/ipc-client.js';
import { createScratchListClient, createScratchListFence } from '../../../chat/scratch-list-client.js';
import { fakeScratchList } from '../../../chat/__tests__/fake-scratch-list.js';
import type { ScratchStore } from '../../../chat/scratch-store.js';
export function nativeScratchListModels(store: ScratchStore, savedQualification: boolean) {
  const fence = createScratchListFence(), calls: { method: string; requestId?: string }[] = [];
  const make = () => {
    if (!savedQualification) return { ...fakeScratchList(store), invalidate() {}, dispose() {} };
    const socket = process.env['INSRC_NATIVE_SAVED_SOCKET']; assert.ok(socket, 'S002 qualification requires its owned daemon socket');
    assert.equal(socket, join(process.env['HOME']!, '.insrc', 'daemon.sock'));
    return createScratchListClient({ fence, openLane: options => {
      const lane = openIpcLane({ ...options, connect: () => createConnection(socket) }), rpc = lane.rpc.bind(lane);
      lane.rpc = <T>(method: string, params?: unknown, requestOptions?: { readonly signal?: AbortSignal | undefined }): Promise<T> => {
        const requestId = params && typeof params === 'object' ? (params as { requestId?: unknown }).requestId : undefined;
        calls.push({ method, ...(typeof requestId === 'string' ? { requestId } : {}) }); return rpc<T>(method, params, requestOptions);
      }; return lane;
    } });
  };
  const browse = make(), menu = make(), control = make();
  return { fence, calls, browse, menu, control, dispose() { browse.dispose(); menu.dispose(); control.dispose(); } };
}

import test from 'node:test';
import assert from 'node:assert/strict';
import { createConnection, createServer, type Socket } from 'node:net';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { runInProcessGroup } from '../../../../src/shared/process-group.js';
import { build } from 'esbuild';
import { createScratchListClient, createScratchListFence, ScratchListError } from '../scratch-list-client.js';
import { openIpcLane, type PersistentIpcLane, type IpcLaneFailure } from '../../../../src/shared/ipc-client.js';
import { SCRATCHPAD_LIST_CAPABILITIES as caps, type ScratchpadListQueryRequest, type ScratchpadListResult } from '../../../../src/shared/scratchpad-list.js';
const epoch = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const request = (requestId: string): ScratchpadListQueryRequest => ({ protocolVersion: 1, requestId, surface: 'panel', limit: 20 });
const result = (requestId: string, generation = 1, indexEpoch = epoch): ScratchpadListResult => ({ protocolVersion: 1, requestId, indexEpoch, generation, status: 'ready', complete: true, entries: [], totalMatches: 0, totalNotes: 0, unavailableCount: 0, reconciledAt: 1, issueCounts: {} });
const code = (expected: string) => (error: unknown) => error instanceof ScratchListError && error.code === expected;
const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
class Lane implements PersistentIpcLane {
  isClosed = false; calls: { method: string; params: any }[] = [];
  reads: { resolve(value: unknown): void }[] = [];
  closes = new Set<(reason: IpcLaneFailure) => void>();
  rpc<T>(method: string, params: any = {}): Promise<T> {
    this.calls.push({ method, params });
    if (method.endsWith('.capabilities')) return Promise.resolve(caps as T);
    if (method.endsWith('.cancel')) return Promise.resolve({ ...params, cancelled: true } as T);
    if (method.endsWith('.reconcile')) return Promise.resolve({ protocolVersion: 1, requestId: params.requestId, indexEpoch: epoch, generation: 4, status: 'ready' } as T);
    return new Promise(resolve => { this.reads.push({ resolve: value => resolve(value as T) }); });
  }
  onClose(listener: (reason: IpcLaneFailure) => void) { this.closes.add(listener); return () => this.closes.delete(listener); }
  dispose() { if (this.isClosed) return; this.isClosed = true; for (const listener of this.closes) listener('closed'); this.closes.clear(); }
}

test('shared mutation fence rejects pre-delete replies failed refreshes and old committed generations across independent consumers', async () => {
  const fence = createScratchListFence(), lane = new Lane(), otherLane = new Lane();
  const browse = createScratchListClient({ fence, openLane: () => lane }), menu = createScratchListClient({ fence, openLane: () => otherLane });
  try {
    const before = browse.query(request('before-delete')), stale = assert.rejects(before, code('Stale')); await flush();
    const token = fence.begin(); browse.invalidate(); menu.invalidate();
    lane.reads[0]!.resolve(result('before-delete')); await stale;
    await assert.rejects(browse.query(request('failed-refresh')), code('Unavailable'));
    await assert.rejects(menu.query({ protocolVersion: 1, requestId: 'failed-menu', surface: 'menu', limit: 10 }), code('Unavailable'));
    assert.equal(otherLane.calls.length, 0, 'Failed reconciliation cannot quietly query an older generation');
    assert.equal(fence.commit(token, { protocolVersion: 1, requestId: 'reconciled-delete', indexEpoch: epoch, generation: 7, status: 'ready' }), true);
    const older = browse.query(request('old-generation')), rejected = assert.rejects(older, code('Unavailable')); await flush();
    lane.reads.at(-1)!.resolve({ ...result('old-generation', 6), entries: [{ ref: { repo: 'insrc:scratchpads:home', stableId: 'deleted.md' }, titleDisplay: 'Deleted note', titleTruncated: false, previewText: '', previewTruncated: false, mtime: 1, size: 1, sourceDigest: 'a'.repeat(64) }], totalMatches: 1, totalNotes: 1 }); await rejected;
    const fresh = menu.query({ protocolVersion: 1, requestId: 'fresh-menu', surface: 'menu', limit: 10 }); await flush(); otherLane.reads[0]!.resolve(result('fresh-menu', 7)); assert.equal((await fresh).entries.length, 0);
    const restart = browse.query(request('restart')); await flush(); lane.reads.at(-1)!.resolve(result('restart', 0, 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'));
    // An ingestion restart changes the index epoch without closing the daemon
    // socket. Retire that lane so Retry can negotiate rather than guessing.
    await assert.rejects(restart, code('Unavailable'));
    assert.equal(lane.isClosed, true);
  } finally { browse.dispose(); menu.dispose(); }
});

test('list adapter negotiates once rejects malformed stale epoch generation and request replies and fences disposed lifetimes', async () => {
  const lane = new Lane(), client = createScratchListClient({ openLane: () => lane });
  try {
    const first = client.query(request('first')); await flush();
    const old = assert.rejects(first, code('Stale'));
    const latest = client.query(request('latest')); await flush();
    assert.equal(lane.calls.filter(c => c.method.endsWith('.capabilities')).length, 1);
    assert.deepEqual(lane.calls.filter(c => c.method.endsWith('.cancel')).map(c => c.params.requestId), ['first']);
    lane.reads[1]!.resolve(result('latest')); assert.equal((await latest).requestId, 'latest');
    lane.reads[0]!.resolve(result('first')); await old;
    for (const [id, reply] of [['wrong-request', result('someone-else')], ['wrong-counts', { ...result('wrong-counts'), totalMatches: 1 }], ['unknown-field', { ...result('unknown-field'), body: 'PRIVATE_NOTE' }]] as const) {
      const pending = client.query(request(id)), rejected = assert.rejects(pending, code('Unavailable')); await flush(); lane.reads.at(-1)!.resolve(reply); await rejected;
    }
    await client.reconcile({ protocolVersion: 1, requestId: 'saved' });
    const older = client.query(request('generation')), rejected = assert.rejects(older, code('Unavailable')); await flush(); lane.reads.at(-1)!.resolve(result('generation', 3)); await rejected;
    const closing = client.query(request('closed')), closed = assert.rejects(closing, code('Stale')); await flush(); client.dispose(); lane.reads.at(-1)!.resolve(result('closed', 4)); await closed;
    await assert.rejects(client.query(request('after')), code('Stale'));
  } finally { client.dispose(); }
});

test('invalidation cancels only the live connection and reconnect resets capability epoch generation and request lifetime', async () => {
  const lanes: Lane[] = [], client = createScratchListClient({ openLane: () => { const lane = new Lane(); lanes.push(lane); return lane; } });
  try {
    const old = client.query(request('old')), cancelled = assert.rejects(old, code('Stale')); await flush();
    client.invalidate(); await flush(); lanes[0]!.reads[0]!.resolve(result('old')); await cancelled;
    assert.equal((await client.cancel({ protocolVersion: 1, requestId: 'foreign' })).cancelled, false);
    const pending = client.query(request('before-restart')), stale = assert.rejects(pending, code('Stale')); await flush(); lanes[0]!.dispose();
    const fresh = client.query(request('after-restart')); await flush();
    lanes[1]!.reads[0]!.resolve(result('after-restart', 0, 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb')); assert.equal((await fresh).generation, 0);
    lanes[0]!.reads[1]!.resolve(result('before-restart', 99)); await stale;
    assert.equal(lanes.length, 2); assert.equal(lanes[1]!.calls[0]!.method, 'scratchpad.list.capabilities');
  } finally { client.dispose(); }
});

test('index epoch change retires a live query or control lane and Retry renegotiates without dropping mutation floors', async () => {
  for (const operation of ['query', 'reconcile'] as const) {
    let currentEpoch = epoch, currentGeneration = 7;
    const lanes: Lane[] = [], fence = createScratchListFence();
    const token = fence.begin();
    fence.commit(token, { protocolVersion: 1, requestId: 'floor', indexEpoch: epoch, generation: 7, status: 'ready' });
    const client = createScratchListClient({ fence, openLane: () => {
      class EpochLane extends Lane {
        override rpc<T>(method: string, params: any = {}): Promise<T> {
          if (method.endsWith('.capabilities') || method.endsWith('.cancel')) return super.rpc(method, params);
          this.calls.push({ method, params });
          return Promise.resolve((method.endsWith('.reconcile')
            ? { protocolVersion: 1, requestId: params.requestId, indexEpoch: currentEpoch, generation: currentGeneration, status: 'ready' }
            : result(params.requestId, currentGeneration, currentEpoch)) as T);
        }
      }
      const lane = new EpochLane(); lanes.push(lane); return lane;
    } });
    const read = (id: string) => operation === 'query' ? client.query(request(id)) : client.reconcile({ protocolVersion: 1, requestId: id });
    try {
      await read('before'); currentEpoch = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'; currentGeneration = 0;
      await assert.rejects(read('changed'), code('Unavailable'));
      assert.equal(lanes[0]!.isClosed, true);
      assert.equal(fence.accepts(fence.capture(), result('older', 6)), false, 'Retiring a lane must retain the mutation floor');
      assert.equal((await read('retry')).indexEpoch, currentEpoch);
      assert.equal(lanes.length, 2); assert.equal(lanes[1]!.calls[0]!.method, 'scratchpad.list.capabilities');
    } finally { client.dispose(); }
  }
});

test('real persistent sockets expose old unavailable malformed and typed daemon errors and isolate menu from browse cancellation', async () => {
  const sockets = new Set<Socket>(), requests: { socket: Socket; request: any }[] = [];
  let mode = 'old';
  const server = createServer(socket => {
    sockets.add(socket); socket.on('error', () => {}); socket.on('close', () => sockets.delete(socket)); let buffer = '';
    socket.on('data', chunk => {
      buffer += chunk.toString();
      for (;;) {
        const end = buffer.indexOf('\n'); if (end < 0) break;
        const req = JSON.parse(buffer.slice(0, end)); buffer = buffer.slice(end + 1); requests.push({ socket, request: req });
        const reply = (value: unknown, error = false) => socket.write(JSON.stringify({ id: req.id, [error ? 'error' : 'result']: value }) + '\n');
        if (mode === 'old') { reply('unknown method: scratchpad.list.capabilities', true); continue; }
        if (mode === 'disconnect') { socket.destroy(); continue; }
        if (req.method.endsWith('.capabilities')) { reply(mode === 'bad-capability' ? { ...caps, maxNoteBytes: 99 } : caps); continue; }
        if (req.method.endsWith('.cancel')) { reply({ ...req.params, cancelled: true }); continue; }
        if (mode === 'typed') { reply({ code: 'Busy', message: 'PRIVATE_NOTE_CANARY' }, true); continue; }
        if (mode === 'held') continue;
        reply(mode === 'malformed' ? { ...result(req.params.requestId), entries: 'not-cards' } : result(req.params.requestId));
      }
    });
  });
  server.listen(0, '127.0.0.1'); await once(server, 'listening'); const address = server.address(); assert.ok(address && typeof address === 'object');
  const openLane = (options: Parameters<typeof openIpcLane>[0]) => openIpcLane({ ...options, connect: () => createConnection({ port: address.port, host: '127.0.0.1' }) });
  const client = createScratchListClient({ openLane });
  let menu: ReturnType<typeof createScratchListClient> | undefined;
  try {
    await assert.rejects(client.query(request('old')), code('UpdateRequired'));
    mode = 'disconnect'; await assert.rejects(client.query(request('disconnected')), error => error instanceof ScratchListError && /Retry/.test(error.message));
    mode = 'bad-capability'; await assert.rejects(client.query(request('bad-cap')), code('UpdateRequired'));
    mode = 'malformed'; await assert.rejects(client.query(request('malformed')), code('Unavailable'));
    mode = 'typed'; await assert.rejects(client.query(request('typed')), error => error instanceof ScratchListError && error.code === 'Busy' && !error.message.includes('PRIVATE_NOTE_CANARY'));
    mode = 'ready'; assert.equal((await client.query(request('recovered'))).status, 'ready');
    menu = createScratchListClient({ openLane }); await menu.capabilities(); mode = 'held';
    const browse = client.query(request('browse')), browseStale = assert.rejects(browse, code('Stale'));
    const recent = menu.query({ protocolVersion: 1, requestId: 'menu', surface: 'menu', limit: 10 });
    while (!requests.some(r => r.request.params.requestId === 'menu')) await new Promise(resolve => setTimeout(resolve, 5));
    const browseOwner = requests.find(r => r.request.params.requestId === 'browse')!, menuOwner = requests.find(r => r.request.params.requestId === 'menu')!;
    assert.notEqual(browseOwner.socket, menuOwner.socket);
    await client.cancel({ protocolVersion: 1, requestId: 'browse' });
    assert.equal(requests.at(-1)!.socket, browseOwner.socket);
    browseOwner.socket.write(JSON.stringify({ id: browseOwner.request.id, result: result('browse') }) + '\n'); await browseStale;
    menuOwner.socket.write(JSON.stringify({ id: menuOwner.request.id, result: result('menu') }) + '\n'); assert.equal((await recent).requestId, 'menu');
  } finally { client.dispose(); menu?.dispose(); for (const socket of sockets) socket.destroy(); await new Promise<void>(resolve => server.close(() => resolve())); }
});

test('production list consumers require injected daemon model and contain no local list or database fallback', () => {
  for (const file of ['scratch-host.ts', '../panels/scratch-panels.ts', 'scratch-list-client.ts']) {
    const source = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    assert.doesNotMatch(source, /\.listScratches\(|(?:readFile|readdir|LMDB|LanceDB)\(/);
  }
  const activation = readFileSync(new URL('../../extension.ts', import.meta.url), 'utf8');
  assert.match(activation, /list: scratchBrowseList/); assert.match(activation, /list: scratchMenuList/);
  const native = readFileSync(new URL('../../panels/__tests__/fixtures/scratch-editor-authoring-host.ts', import.meta.url), 'utf8');
  assert.match(native,/nativeScratchListModels\(store,savedQualification\)/);
  const models=readFileSync(new URL('../../panels/__tests__/fixtures/scratch-native-list-models.ts',import.meta.url),'utf8');
  assert.match(models,/if \(!savedQualification\) return.*fakeScratchList/);
  assert.match(models,/S002 qualification requires its owned daemon socket/);
  assert.match(models,/return createScratchListClient/);
  assert.doesNotMatch(native, /createScratchListClient/);
});

test('list adapter passes host and webview production typechecks and the private native fixture bundles', async () => {
  const compiler = createRequire(import.meta.url).resolve('typescript/bin/tsc');
  for (const config of ['tsconfig.json', 'tsconfig.webview.json']) {
    const result = await runInProcessGroup(process.execPath, [compiler, '-p', fileURLToPath(new URL(`../../../${config}`, import.meta.url)), '--noEmit'], { timeoutMs: 120000 });
    assert.equal(result.timedOut, false); assert.equal(result.exitCode, 0, result.stdout + result.stderr);
  }
  const bundle = await build({ entryPoints: [fileURLToPath(new URL('../../panels/__tests__/fixtures/scratch-editor-authoring-host.ts', import.meta.url))], bundle: true, platform: 'node', format: 'cjs', target: 'node22', external: ['vscode'], write: false, logLevel: 'silent' });
  assert.equal(bundle.outputFiles.length, 1);
});

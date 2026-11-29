import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createConnection, type Socket } from 'node:net';
import { once } from 'node:events';
import type { Worker } from 'node:worker_threads';
import type { SavedScratchpadIndex } from '../threads/scratchpad-index.js';
import type { ForwardRequest } from '../server.js';

const home = mkdtempSync(join(tmpdir(), 'scratch-rpc-home-')); process.env['HOME'] = home; process.env['INSRC_TEST_HOOKS'] = '1';
const { PATHS } = await import('../../shared/paths.js');
const { declareLiveStoreOwner, closeGraphStore, resetLiveStoreDeclarationsForTests, getGraphStore, getStoreHealth } = await import('../../db/graph/store.js');
const { initializeScratchpadIndex, publishScratchpadRows } = await import('../../scratchpads/store.js');
const { projectScratchpad } = await import('../../scratchpads/projection.js');
const { HOME_SCRATCHPAD_SCOPE } = await import('../../shared/scratchpad-identity.js');
const { parseScratchpadListCapabilities, parseScratchpadListResult, parseScratchpadListReconcileResult, parseScratchpadListError } = await import('../../shared/scratchpad-list.js');
const { ThreadServices } = await import('../threads/main-services.js');
const { Supervisor } = await import('../threads/supervisor.js');
const { Router } = await import('../threads/router.js');
const { methodClasses } = await import('../threads/method-class.js');
const { startSavedScratchpadIndex } = await import('../threads/scratchpad-index.js');
const { startSavedScratchpadQueries } = await import('../threads/scratchpad-query-workers.js');
const { buildHandlerRuntime } = await import('../handler-runtime.js');
const { IpcServer, directDispatch } = await import('../server.js');
const { StructuredIpcError } = await import('../../shared/ipc-error.js');
const { MAIN_THREAD_STATE_METHODS } = await import('../threads/method-class.js');
const { RPC_AUDIT } = await import('../repo-call-audit.js');
const { registeredMethods } = await import('./helpers/call-inventory.js');

interface Reply { id: number; result?: unknown; error?: unknown }
class Client {
  private next = 0; private buffer = ''; readonly sizes: number[] = [];
  private readonly pending = new Map<number, { resolve: (reply: Reply) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> }>();
  constructor(readonly socket: Socket) {
    socket.setEncoding('utf8');
    socket.on('data', chunk => {
      this.buffer += chunk;
      for (;;) {
        const end = this.buffer.indexOf('\n'); if (end < 0) break;
        const line = this.buffer.slice(0, end); this.buffer = this.buffer.slice(end + 1); this.sizes.push(Buffer.byteLength(line));
        const reply = JSON.parse(line) as Reply, pending = this.pending.get(reply.id); if (!pending) continue;
        this.pending.delete(reply.id); clearTimeout(pending.timer); pending.resolve(reply);
      }
    });
    const closed = () => { for (const request of this.pending.values()) { clearTimeout(request.timer); request.reject(new Error('owned socket closed')); } this.pending.clear(); };
    socket.on('error', closed); socket.on('close', closed);
  }
  call(method: string, params: unknown = {}): Promise<Reply> {
    const id = ++this.next;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error('owned socket timed out')); }, 10000);
      this.pending.set(id, { resolve, reject, timer });
      this.socket.write(JSON.stringify({ id, method, params, client: { label: 'same-untrusted-label', pid: process.pid } }) + '\n');
    });
  }
  async close() { if (this.socket.destroyed) return; const closed = once(this.socket, 'close'); this.socket.destroy(); await closed; }
}
async function client(path: string) { const socket = createConnection(path); await once(socket, 'connect'); return new Client(socket); }
function event(worker: Worker, op: string) {
  const pending = new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => { cleanup(); reject(new Error(`No worker event ${op}`)); }, 10000);
    const accept = (message: { op?: string }) => { if (message?.op === op) { cleanup(); resolve(); } };
    const exited = () => { cleanup(); reject(new Error('Owned worker exited before event')); };
    const cleanup = () => { clearTimeout(timer); worker.off('message', accept); worker.off('exit', exited); };
    worker.on('message', accept); worker.once('exit', exited);
  });
  void pending.catch(() => undefined); return pending;
}
const request = (id: string, search = '') => ({ protocolVersion: 1 as const, requestId: id, surface: 'panel' as const, limit: 20 as const, search });

test('compiled daemon workers and real sockets enforce protocol capabilities complete partial degraded queries and owner-only cancellation', { timeout: 30000 }, async () => {
  assert.equal(PATHS.insrc, join(home, '.insrc')); declareLiveStoreOwner();
  const root = join(PATHS.insrc, 'scratches'); mkdirSync(root, { recursive: true });
  const body = '# Heading\n\nfirst\nsecond\nthird\nUNIQUE_SAVED_TAIL', source = join(root, 'real.md'); writeFileSync(source, body);
  const services = new ThreadServices(() => ({ startedAt: Date.now(), modelState: { status: 'ready' }, installedCommit: 'test' }));
  const graph = await getGraphStore(), beforeRepos = [...graph.repo.getRange()], beforeEntities = [...graph.entity.getRange()];
  const initial = await initializeScratchpadIndex();
  const partial = projectScratchpad({ ref: { repo: HOME_SCRATCHPAD_SCOPE, stableId: 'real.md' }, filePath: source, content: body, bytes: Buffer.from(body), sourceDigest: 'a'.repeat(64), stat: { isFile: true, ino: 1, size: Buffer.byteLength(body), mtimeMs: 1, identity: { dev: '1', ino: '1', mtimeNs: '1', ctimeNs: '1' } } });
  await publishScratchpadRows({ indexEpoch: initial.indexEpoch, changes: [{ stableId: 'real.md', row: { ...partial, status: 'ready' } }] });
  let dispatch!: ForwardRequest;
  const router = new Router({ classOf: methodClasses.classOf, registry: services.registry, routed: new Set(['session']), local: (r, d) => dispatch(r, d) });
  const fatal: string[] = [], supervisor = new Supervisor({ services, router, shutdown: why => fatal.push(why) });
  // Exercise the compiled package entries, not a replacement test worker.
  const start = supervisor.startOrReplace.bind(supervisor);
  supervisor.startOrReplace = spec => start({ ...spec, script: `../../../out/daemon/threads/${spec.script}` });
  const queries = startSavedScratchpadQueries(supervisor); let index: SavedScratchpadIndex | undefined;
  const owner: SavedScratchpadIndex = { ready: Promise.resolve(), reconcile: refs => index!.reconcile(refs), ensureFresh: () => index!.ensureFresh(), stop: async () => { await index?.stop(); } };
  const runtime = buildHandlerRuntime({ db: {} as never, configStore: {} as never, queue: {} as never, indexer: {} as never, startedAt: Date.now(), shutdown() {}, attachedClients: () => [], understandingService: () => undefined, scratchpadList: { index: owner, queries: queries.service } });
  runtime.rpcHandlers['legacy.fail'] = async () => { throw new Error('legacy failure'); };
  dispatch = directDispatch(runtime.rpcHandlers, runtime.streamHandlers);
  const path = join(home, 'daemon.sock'), server = new IpcServer(router.forward, Date.now, path);
  const clients: Client[] = [];
  try {
    await queries.ready; await server.listen(); const a = await client(path), b = await client(path); clients.push(a, b);
    assert.ok(parseScratchpadListCapabilities((await a.call('scratchpad.list.capabilities')).result));
    const firstRequest = request('partial'), first = parseScratchpadListResult((await a.call('scratchpad.list.query', firstRequest)).result, firstRequest);
    assert.ok(first); assert.equal(first.status, 'indexing'); assert.equal(first.complete, false); assert.equal(first.totalMatches, 1);
    index = startSavedScratchpadIndex(supervisor); await index.ensureFresh(); const producerId = supervisor.current('saved-scratchpads')!.threadId;
    const reconRequest = { protocolVersion: 1 as const, requestId: 'reconcile', refs: [{ repo: HOME_SCRATCHPAD_SCOPE, stableId: 'real.md' }] };
    const reconciled = parseScratchpadListReconcileResult((await a.call('scratchpad.list.reconcile', reconRequest)).result, reconRequest); assert.ok(reconciled); assert.equal(reconciled.status, 'ready');
    const readyRequest = request('ready', 'unique_saved_tail'), ready = parseScratchpadListResult((await a.call('scratchpad.list.query', readyRequest)).result, readyRequest);
    assert.ok(ready); assert.equal(ready.complete, true); assert.equal(ready.generation, reconciled.generation); assert.equal(ready.indexEpoch, reconciled.indexEpoch); assert.equal(ready.entries[0]!.previewText, 'first\nsecond\nthird');
    for (const [method, params, code] of [
      ['scratchpad.list.query', { ...request('bad'), root: '/untrusted' }, 'InvalidParams'],
      ['scratchpad.list.query', { ...request('version'), protocolVersion: 2 }, 'UnsupportedVersion'],
      ['scratchpad.list.query', { ...request('version-extra'), protocolVersion: 2, extra: true }, 'InvalidParams'],
      ['scratchpad.list.reconcile', { protocolVersion: 1, requestId: 'bad-ref', refs: [{ repo: HOME_SCRATCHPAD_SCOPE, stableId: '../secret.md' }] }, 'InvalidParams'],
      ['scratchpad.list.capabilities', { extra: 'SECRET_QUERY_CANARY' }, 'InvalidParams'],
    ] as const) { const error = parseScratchpadListError((await a.call(method, params)).error); assert.ok(error); assert.equal(error.code, code); assert.ok(!error.message.includes('SECRET_QUERY_CANARY')); }
    assert.equal((await a.call('legacy.fail')).error, 'legacy failure');
    assert.deepEqual((await a.call('scratchpad.list.unknown')).error, { code: 'MethodNotFound', message: 'Saved-note list method is unavailable; update the client or daemon' });
    assert.match(String((await a.call('legacy.unknown')).error), /unknown method/);
    writeFileSync(join(root, 'bad.md'), Buffer.from([255]));
    await a.call('scratchpad.list.reconcile', { protocolVersion: 1, requestId: 'refresh' });
    const degradedRequest = request('degraded'), degraded = parseScratchpadListResult((await a.call('scratchpad.list.query', degradedRequest)).result, degradedRequest);
    assert.ok(degraded); assert.equal(degraded.status, 'degraded'); assert.equal(degraded.complete, false); assert.equal(degraded.totalNotes, 2); assert.equal(degraded.unavailableCount, 1); assert.deepEqual(degraded.issueCounts, { 'invalid-utf8': 1 });
    // Exercise actual JSON escape expansion close to the response budget.
    for (let i = 0; i < 20; i++) writeFileSync(join(root, `budget-${i}.md`), `# Budget ${i}\n\n` + '\0'.repeat(16384) + '\nHIDDEN_BUDGET_SUFFIX');
    await a.call('scratchpad.list.reconcile', { protocolVersion: 1, requestId: 'budget-refresh' });
    const budgetRequest = request('budget', 'hidden_budget_suffix'), packet = await a.call('scratchpad.list.query', budgetRequest);
    const budget = parseScratchpadListResult(packet.result, budgetRequest); assert.ok(budget); assert.equal(budget.totalMatches, 20); assert.equal(budget.entries.length, 20);
    assert.ok(budget.entries.every(card => card.previewTruncated && Buffer.byteLength(card.previewText) === 16384));
    const encoded = Buffer.byteLength(JSON.stringify(packet)); assert.ok(encoded > 1900000 && encoded <= 2097152, String(encoded));
    const reader = supervisor.current('saved-scratchpad-query-1')!;
    const armed = event(reader.worker, 'test.pause-armed'); reader.worker.postMessage({ op: 'test.pause-next-read' }); await armed;
    const opened = event(reader.worker, 'test.reader-opened'), running = a.call('scratchpad.list.query', request('owned-cancel')); await opened;
    assert.deepEqual((await b.call('scratchpad.list.cancel', { protocolVersion: 1, requestId: 'owned-cancel' })).result, { protocolVersion: 1, requestId: 'owned-cancel', cancelled: false });
    assert.deepEqual((await a.call('scratchpad.list.cancel', { protocolVersion: 1, requestId: 'owned-cancel' })).result, { protocolVersion: 1, requestId: 'owned-cancel', cancelled: true });
    assert.equal(parseScratchpadListError((await running).error)?.code, 'QueryCancelled');
    const closed = event(reader.worker, 'test.reader-closed'); reader.worker.postMessage({ op: 'test.resume-read' }); await closed;
    assert.equal(supervisor.current('saved-scratchpads')!.threadId, producerId); assert.equal(supervisor.createdCount(), 3);
    assert.ok(a.sizes.every(bytes => bytes <= 2097152) && b.sizes.every(bytes => bytes <= 2097152));
    assert.deepEqual([...(await getGraphStore()).repo.getRange()], beforeRepos); assert.deepEqual([...(await getGraphStore()).entity.getRange()], beforeEntities); assert.equal(readFileSync(source, 'utf8'), body);
    assert.equal(getStoreHealth().state, 'ok'); assert.deepEqual(fatal, []);
    const roles = services.board.snapshot().threads.map(row => row.role); assert.equal(roles.filter(role => role === 'scratchpad-query').length, 2); assert.equal(roles.filter(role => role === 'scratchpad-index').length, 1);
  } finally {
    supervisor.stop(); for (const connection of clients) await connection.close(); await server.close(); await queries.service.close(); await index?.stop().catch(() => {}); await supervisor.terminateAll(); await closeGraphStore(); resetLiveStoreDeclarationsForTests();
    assert.equal(services.board.snapshot().threads.filter(row => row.role === 'scratchpad-query' || row.role === 'scratchpad-index').length, 0);
    rmSync(home, { recursive: true, force: true });
  }
});

test('compiled private worker assets ship and RPC read paths contain no note or query logging', () => {
  for (const name of ['scratchpad-index-worker', 'scratchpad-query-worker']) assert.ok(existsSync(new URL(`../../../out/daemon/threads/${name}.js`, import.meta.url)), name);
  for (const path of ['../scratchpad-list-rpc.ts', '../../scratchpads/query.ts', '../../scratchpads/query-service.ts']) {
    const source = readFileSync(new URL(path, import.meta.url), 'utf8'); assert.doesNotMatch(source, /\b(?:console|log)\.(?:log|info|debug|trace|warn|error)\s*\(/);
  }
});

test('private list methods are main-owned registry entries and daemon-store audit never requires home repo registration', () => {
  assert.deepEqual(Object.keys(RPC_AUDIT).sort(), registeredMethods());
  for (const name of ['scratchpad.list.capabilities', 'scratchpad.list.query', 'scratchpad.list.reconcile', 'scratchpad.list.cancel']) {
    assert.equal(methodClasses.classOf(name), 'session'); assert.equal(MAIN_THREAD_STATE_METHODS.has(name), true);
    assert.ok(RPC_AUDIT[name] && RPC_AUDIT[name]!.kind !== 'modifying'); assert.equal(RPC_AUDIT[name]!.repoParam, undefined);
  }
});

test('structured errors retain private-session masking without exposing error detail', async () => {
  const reply = await new Promise<import('../threads/channel.js').ReplyEnvelope>(resolve => {
    directDispatch({ 'private.fail': async () => { throw new StructuredIpcError({ code: 'InvalidParams', message: 'PRIVATE_NOTE_CANARY' }); } })({
      kind: 'request', requestId: 'private', method: 'private.fail', params: {}, stream: false,
      trustedContext: { connectionIdentity: 'owned', daemonEpoch: 'epoch', connectionExecution: { mode: 'session-memory' } as never },
    }, envelope => { if (envelope.kind === 'reply') resolve(envelope); });
  });
  assert.equal(reply.error, 'unsupported-temporary'); assert.equal(reply.structuredError, undefined); assert.ok(!JSON.stringify(reply).includes('PRIVATE_NOTE_CANARY'));
});

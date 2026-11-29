import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Worker, MessageChannel } from 'node:worker_threads';
import { createConnection } from 'node:net';

const home = mkdtempSync(join(tmpdir(), 'scratch-worker-home-'));
process.env['HOME'] = home;
const { PATHS } = await import('../../shared/paths.js');
const { createStoreGuardBlock } = await import('../../db/store-guard.js');
const { createLockBlock } = await import('../../shared/locks/lock-manager.js');
const { serveHub } = await import('../../daemon/threads/channel.js');
const { IpcServer, directDispatch } = await import('../../daemon/server.js');

test('daemon-owned worker serially ingests twenty full-bound notes while main socket remains responsive and unchanged bodies are skipped', async () => {
  assert.equal(PATHS.insrc, join(home, '.insrc'));
  const root = join(PATHS.insrc, 'scratches'); mkdirSync(root, { recursive: true });
  const content = '# Full bound\n\n' + 'x'.repeat(1048576 - Buffer.byteLength('# Full bound\n\n'));
  for (let i = 0; i < 20; i++) writeFileSync(join(root, `full-${i}.md`), content);
  const { port1, port2 } = new MessageChannel();
  const detach = serveHub(port1, {});
  const fixture = new URL('./fixtures/ingest-worker.ts', import.meta.url).href;
  const bootstrap = `import(${JSON.stringify(import.meta.resolve('tsx/esm/api'))}).then(async({register})=>{register();await import(${JSON.stringify(fixture)});});`;
  const socketPath = join(home, 'main.sock');
  const server = new IpcServer(directDispatch({ 'daemon.test-ping': async () => 'pong' }), Date.now, socketPath);
  await server.listen();
  const worker = new Worker(bootstrap, { eval: true, workerData: { guardBlock: createStoreGuardBlock(), lockBlock: createLockBlock(), hubPort: port2 }, transferList: [port2] });
  const exited = new Promise<number>(resolve => worker.once('exit', resolve));
  let probe: ReturnType<typeof createConnection> | undefined;
  let done = false, respondedDuringIngestion = false;
  const result = new Promise<Record<string, any>>((resolve, reject) => {
    worker.on('message', message => {
      if (message.op === 'read' && message.opens === 1) {
        const started = performance.now(), socket = createConnection(socketPath); let received = ''; probe = socket;
        socket.once('connect', () => socket.write(JSON.stringify({ id: 1, method: 'daemon.test-ping', params: {} }) + '\n'));
        socket.on('data', bytes => { received += bytes; if (received.includes('\n')) { respondedDuringIngestion = !done && JSON.parse(received.trim()).result === 'pong' && performance.now() - started < 500; socket.destroy(); } });
        socket.once('error', reject);
      }
      if (message.op === 'done') { done = true; resolve(message); }
      if (message.op === 'error') reject(new Error(message.message));
    });
    worker.once('error', reject);
    worker.once('exit', () => { if (!done) reject(new Error('Worker exited before ingestion result')); });
  });
  const timeout = setTimeout(() => { void worker.terminate(); }, 30000);
  try {
    const evidence = await result;
    assert.ok(evidence.threadId > 0); assert.equal(evidence.initialOpens, 20); assert.equal(evidence.finalOpens, 20);
    assert.equal(evidence.maxActive, 1); assert.equal(evidence.active, 0); assert.equal(evidence.meta.totalNotes, 20); assert.equal(evidence.meta.authoritative, true);
    assert.equal(respondedDuringIngestion, true, 'The main thread must answer while actual full-bound ingestion is still running');
    const code = await exited; assert.equal(code, 0);
  } finally {
    clearTimeout(timeout); probe?.destroy(); await worker.terminate(); detach(); port1.close();
    await server.close(); rmSync(home, { recursive: true, force: true });
  }
});

import assert from 'node:assert/strict';
import { lstat, mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer, Socket } from 'node:net';
import { join } from 'node:path';
import { test } from 'node:test';
import { createDaemonConnection } from '../activation.js';
import { observeDetailedStatus } from './fixtures/exact-gateway-observation.js';

test('a stalled Detailed Status invocation cannot overrun the gateway observation budget', async () => {
  const originalConnect = Socket.prototype.connect;
  await assert.rejects(observeDetailedStatus({
    home: '/unused', endpoint: '/unused/daemon.sock', installationId: 'test-installation',
    instanceId: 'test-instance', releaseId: 'predecessor',
  }, () => new Promise(() => {}), 20), /received no daemon.status reply from predecessor .* within 20 ms/);
  assert.equal(Socket.prototype.connect, originalConnect);
});

test('the native gateway observer follows the expected daemon across socket replacement', {
  skip: !['darwin', 'linux'].includes(process.platform),
}, async t => {
  const home = await mkdtemp(join(await realpath('/tmp'), 'iq-gateway-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  const endpoint = join(home, 'daemon.sock');
  const install = join(home, 'install');
  await mkdir(install);
  const installationId = 'test-installation';
  const { client } = createDaemonConnection(endpoint);
  const originalConnect = Socket.prototype.connect;

  for (const releaseId of ['predecessor', 'successor']) {
    const instanceId = `${releaseId}-instance`;
    const server = createServer(socket => {
      socket.once('data', bytes => {
        const { id, method } = JSON.parse(bytes.toString());
        assert.equal(method, 'daemon.status');
        socket.write(JSON.stringify({ id, result: { uptime: 1, repos: [] } }).slice(0, -1));
        socket.end('}\n');
      });
    });
    await new Promise<void>(resolve => server.listen(endpoint, resolve));
    try {
      const socket = await lstat(endpoint, { bigint: true });
      await writeFile(join(install, 'daemon-identity.json'), JSON.stringify({ schemaVersion: 1,
        ready: { identity: { state: 'ready', releaseId, instanceId, installationId }, endpoint: { address: endpoint } },
        socket: { device: String(socket.dev), inode: String(socket.ino) },
      }));
      const peer = { home, endpoint, installationId, releaseId, instanceId };
      const observed = await observeDetailedStatus(peer, async () => assert.equal((await client.status()).uptime, 1), 2_000);
      assert.equal(observed.instanceId, instanceId);
      assert.equal(observed.socket.inode, String(socket.ino));
      if (releaseId === 'successor') {
        await assert.rejects(observeDetailedStatus({ ...peer, instanceId: 'predecessor-instance' }, () => client.status(), 100),
          /received no daemon.status reply from successor/);
      }
      assert.equal(Socket.prototype.connect, originalConnect);
    } finally {
      await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    }
  }
});

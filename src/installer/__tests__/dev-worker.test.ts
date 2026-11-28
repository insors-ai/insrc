import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { once } from 'node:events';
import { PassThrough } from 'node:stream';
import { randomUUID } from 'node:crypto';
import { node22Fixture, trackRuntimeFixtureConsumer } from './_runtime-fixture.js';
import { spawnFixture } from '../../daemon/tools/__tests__/_proc.js';
import { DevWorkerInput, devWorkerPaths, executeDevWorker } from '../dev-worker.js';
import { createDevSourceOffer, devPreparationPaths } from '../dev.js';
import { runtimeArchive } from '../runtime-policy.js';
import { ownedRuntimeHome } from './_owned-runtime-home.js';
import { allowDevFixtureLinks } from './_dev-fixture-links.js';
import { devRuntimeFixture } from './_dev-runtime-fixture.js';
const capture = await ownedRuntimeHome('idw-'), home = join(capture.root, 'h');
before(async () => { await devRuntimeFixture(home, { os: process.platform as 'darwin' | 'linux' | 'win32', arch: process.arch as 'arm64' | 'x64', baseline: 'protocol-fixture' }, 'home', capture); });
after(async () => {
  try { await allowDevFixtureLinks(capture); } catch (cause) { capture.retain(cause); }
  await capture.cleanup();
});
test('source worker rejects same-version foreign executing Node before control admission', async () => {
  const target = { os: process.platform as 'darwin' | 'linux' | 'win32', arch: process.arch as 'arm64' | 'x64', baseline: 'protocol-fixture' };
  const sourceOffer = createDevSourceOffer({ kind: 'dev-source', delivery: { mode: 'dev', repository: 'https://example.test/repo.git', branch: 'installer' }, sourceCommit: 'a'.repeat(40), target,
    runtime: { version: '22.22.1', target, sha256: runtimeArchive(target).sha256, relativeExecutable: target.os === 'win32' ? 'node.exe' : 'bin/node' }, recipeVersion: 'dev-v2-app-only' });
  const checkpoint = { schemaVersion: 1, installationId: 'home', operationId: 'foreign-process', attemptId: 'foreign-process', workerNonce: 'n'.repeat(32), sourceOffer,
    ...devPreparationPaths('foreign-process', 'foreign-process'), stage: 'accepted' as const, coordinatorRunId: randomUUID() };
  await assert.rejects(executeDevWorker(home, { schemaVersion: 1, kind: 'prepare', checkpoint }, { work: async () => assert.fail('Foreign process admitted source work') }),
    { code: 'runtime-invalid', message: 'Consumer is not bound to its exact verified installation runtime' });
  assert.equal(existsSync(devWorkerPaths(home, checkpoint).identity), false);
  assert.equal(existsSync(devWorkerPaths(home, checkpoint).checkout), false);
});
async function scenario(name: string): Promise<void> {
  const root = join(capture.root, name), node = await node22Fixture();
  try {
    mkdirSync(root);
    const file = realpathSync('src/installer/__tests__/dev-worker-fixture.mjs');
    const args = name === 'coordinator'
      ? ['--import', 'tsx', '--test', '--test-concurrency=1', '--test-name-pattern=Retained owned group|Whole preparation budget', 'scripts/__tests__/test-harness-coordinator.test.ts']
      : [file, root, name, home];
    const child = trackRuntimeFixtureConsumer(capture, node.trackChild(spawnFixture(node.executable, args, { env: { ...process.env, NODE_OPTIONS: '', NODE_PATH: '', NODE_TEST_CONTEXT: undefined }, stdio: ['ignore', 'pipe', 'pipe'] }))); let output = '';
    child.stdout!.on('data', value => { output += String(value); }); child.stderr!.on('data', value => { output += String(value); });
    const code = (await once(child, 'close'))[0]; assert.equal(code, 0, output);
    if (name === 'coordinator') { assert.match(output, /^# pass 2$/m); assert.match(output, /^# skipped 0$/m); }
  } finally { await node.cleanup(); }
}
test('cancel-or-terminal-eof-drains-owned-preparation-actors-before-return', async () => { await scenario('abort'); await scenario('eof'); await scenario('coordinator'); });
test('held-unknown-or-mismatched-preparation-result-blocks-retry-and-cleanup', async () => { await scenario('tamper'); await scenario('held'); });
test('worker-protocol-rejects-foreign-checkpoint-and-empty-prepared-result', async () => {
  for (const name of ['nested', 'foreign', 'empty', 'missing', 'missing-file', 'tampered-file', 'wrong-size', 'extra-file']) await scenario(name);
});
test('owned-process evidence excludes unregistered detached descendants', async () => { await scenario('unregistered-detached'); });
test('worker completion durably flushes proof and refuses a failed result flush', async () => { await scenario('durable-proof'); await scenario('flush-failure'); await scenario('directory-failure'); });
test('worker input rejects oversized launch and foreign cancellation frames', async () => {
  const target = { os: 'linux' as const, arch: 'arm64' as const, baseline: 'protocol' };
  const sourceOffer = createDevSourceOffer({ kind: 'dev-source', delivery: { mode: 'dev', repository: 'https://example.test/repo.git', branch: 'installer' },
    sourceCommit: 'a'.repeat(40), target, runtime: { version: '22.22.1', target, sha256: runtimeArchive(target).sha256, relativeExecutable: 'bin/node' }, recipeVersion: 'dev-v2-app-only' });
  const checkpoint = { schemaVersion: 1, installationId: 'home', operationId: 'op', attemptId: 'attempt', workerNonce: 'n'.repeat(32), sourceOffer,
    ...devPreparationPaths('op', 'attempt'), stage: 'accepted', coordinatorRunId: randomUUID() };
  for (const frame of ['x'.repeat(70_000), JSON.stringify({ schemaVersion: 1, kind: 'prepare', checkpoint, extra: true }) + '\n']) {
    const stream = new PassThrough(), channel = new DevWorkerInput(stream);
    const pending = assert.rejects(channel.launch, { code: 'schema-invalid' }); stream.write(frame); await pending;
    assert.equal(channel.controller.signal.aborted, true); channel.dispose(); stream.destroy();
  }
  const stream = new PassThrough(), channel = new DevWorkerInput(stream);
  stream.write(JSON.stringify({ schemaVersion: 1, kind: 'prepare', checkpoint }) + '\n'); await channel.launch;
  stream.write(JSON.stringify({ schemaVersion: 1, kind: 'cancel', operationId: 'other', attemptId: checkpoint.attemptId, workerNonce: checkpoint.workerNonce }) + '\n');
  assert.equal(channel.controller.signal.aborted, true);
  assert.equal(channel.controller.signal.reason.code, 'identity-mismatch'); channel.dispose(); stream.destroy();
});

test('worker framing preserves fragmented UTF-8 and rejects malformed byte frames', async () => {
  const target = { os: 'linux' as const, arch: 'arm64' as const, baseline: 'protocol' };
  const sourceOffer = createDevSourceOffer({ kind: 'dev-source', delivery: { mode: 'dev', repository: '/tmp/源/😀', branch: '分支' },
    sourceCommit: 'a'.repeat(40), target, runtime: { version: '22.22.1', target, sha256: runtimeArchive(target).sha256, relativeExecutable: 'bin/node' }, recipeVersion: 'dev-v2-app-only' });
  const checkpoint = { schemaVersion: 1, installationId: 'home', operationId: 'utf8', attemptId: 'attempt', workerNonce: 'n'.repeat(32), sourceOffer,
    ...devPreparationPaths('utf8', 'attempt'), stage: 'accepted', coordinatorRunId: randomUUID() };
  const frame = Buffer.from(JSON.stringify({ schemaVersion: 1, kind: 'prepare', checkpoint }) + '\n');
  for (const width of [1, 2, 7, frame.length]) {
    const stream = new PassThrough(), channel = new DevWorkerInput(stream);
    try {
      for (let offset = 0; offset < frame.length; offset += width) stream.write(frame.subarray(offset, offset + width));
      assert.deepEqual((await channel.launch).checkpoint, checkpoint);
      assert.equal(channel.controller.signal.aborted, false);
    } finally { channel.dispose(); stream.destroy(); }
  }
  const stream = new PassThrough(), channel = new DevWorkerInput(stream);
  try {
    const rejected = assert.rejects(channel.launch);
    stream.write(Buffer.from([0xff, 10])); await rejected;
    assert.equal(channel.controller.signal.aborted, true);
  } finally { channel.dispose(); stream.destroy(); }
});

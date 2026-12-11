import assert from 'node:assert/strict';
import { once } from 'node:events';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { spawnFixture } from '../../daemon/tools/__tests__/_proc.js';
import { allowDevFixtureLinks } from './_dev-fixture-links.js';
import { ownedRuntimeHome } from './_owned-runtime-home.js';
import { completeNode22Fixture, trackRuntimeFixtureConsumer } from './_runtime-fixture.js';

const supported = process.platform === 'darwin' || process.platform === 'linux';
let capture: Awaited<ReturnType<typeof ownedRuntimeHome>> | undefined;
let runtime: Awaited<ReturnType<typeof completeNode22Fixture>> | undefined;
let messages: string[] = [];
before(async () => {
  if (!supported) return;
  capture = await ownedRuntimeHome('ivp-');
  runtime = await completeNode22Fixture();
  const entry = fileURLToPath(new URL('dev-version-preparation-fixture.mjs', import.meta.url));
  const child = spawnFixture(join(runtime.directory, 'bin/node'), [entry, capture.root, runtime.directory], {
    stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, NODE_OPTIONS: '', NODE_PATH: '' },
  });
  runtime.trackChild(child); trackRuntimeFixtureConsumer(capture, child);
  let stdout = '', stderr = '';
  child.stdout!.on('data', data => { stdout = (stdout + String(data)).slice(-16_384); });
  child.stderr!.on('data', data => { stderr = (stderr + String(data)).slice(-32_768); });
  assert.deepEqual(await once(child, 'close'), [0, null], stderr);
  messages = stdout.split('\n');
});
after(async () => {
  try {
    if (!capture) return;
    try { await allowDevFixtureLinks(capture); } catch (cause) { capture.retain(cause); }
    await capture.cleanup();
  } finally { await runtime?.cleanup(); }
});

test('dev source builds once inside its timestamped version and creates no second runtime tree', { skip: !supported }, () => {
  assert.ok(messages.includes('build sealed'));
});

test('native durability and probe failures preserve the incumbent and closed preparation reopens without rebuilding', { skip: !supported }, () => {
  assert.ok(messages.includes('failures contained'));
});

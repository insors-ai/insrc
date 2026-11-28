import { test } from 'node:test';
import assert from 'node:assert/strict';
import { realpathSync } from 'node:fs';
import { once } from 'node:events';
import { dirname } from 'node:path';
import { ownedRuntimeHome } from './_owned-runtime-home.js';
import { allowDevFixtureLinks } from './_dev-fixture-links.js';
import { node22Fixture, trackRuntimeFixtureConsumer } from './_runtime-fixture.js';
import { spawnFixture } from '../../daemon/tools/__tests__/_proc.js';

test('dev parent verifies closed worker application once and rejects corrupt stage before publication or shutdown', async () => {
  const capture = await ownedRuntimeHome('idv-'), node = await node22Fixture().catch(async cause => { await capture.cleanup(); throw cause; });
  try {
    const child = trackRuntimeFixtureConsumer(capture, node.trackChild(spawnFixture(node.executable, [realpathSync('src/installer/__tests__/dev-manager-fixture.mjs'), capture.root, dirname(node.executable), 'integrity'],
      { env: { ...process.env, NODE_OPTIONS: '', NODE_PATH: '' }, stdio: ['ignore', 'pipe', 'pipe'] })));
    let output = '';
    child.stdout!.on('data', data => { output = (output + String(data)).slice(-32_768); });
    child.stderr!.on('data', data => { output = (output + String(data)).slice(-32_768); });
    assert.equal((await once(child, 'close'))[0], 0, output);
  } finally {
    try { await allowDevFixtureLinks(capture); } catch (cause) { capture.retain(cause); }
    try { await capture.cleanup(); } finally { await node.cleanup(); }
  }
});

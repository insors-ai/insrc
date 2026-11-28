import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { once } from 'node:events';
import { completeNode22Fixture, trackRuntimeFixtureConsumer } from './_runtime-fixture.js';
import { spawnFixture } from '../../daemon/tools/__tests__/_proc.js';

import { ownedRuntimeHome } from './_owned-runtime-home.js';
import { allowDevFixtureLinks } from './_dev-fixture-links.js';
// A real lockfile install/build and durable 55k-file payload took 566s on the
// qualification host. Allow finite headroom for the concurrent scoped sweep.
test('dev-complete-payload-native-probe-and-fresh-installed-manager-inspect', { timeout: 1_800_000 }, async t => {
  const capture = await ownedRuntimeHome('ids-'), root = capture.root, runtime = await completeNode22Fixture().catch(async cause => { await capture.cleanup(); throw cause; });
  let complete = false;
  let cancel: (() => void) | undefined;
  try {
    const child = trackRuntimeFixtureConsumer(capture, runtime.trackChild(spawnFixture(runtime.executable, [realpathSync('src/installer/__tests__/dev-complete-payload-fixture.mjs'), realpathSync('.'), root, runtime.directory],
      { env: { ...process.env, NODE_OPTIONS: '', NODE_PATH: '' }, stdio: ['pipe', 'pipe', 'pipe'] }))); let diagnostic = '';
    child.stdin!.on('error', () => {});
    cancel = () => { child.stdin!.end(); };
    t.signal.addEventListener('abort', cancel, { once: true });
    child.stdout!.resume(); child.stderr!.on('data', data => { diagnostic = (diagnostic + String(data)).slice(-32_768); });
    assert.equal((await once(child, 'close'))[0], 0, diagnostic || `Inspect retained smoke evidence at ${root}`);
    t.signal.throwIfAborted();
    const result = JSON.parse(readFileSync(join(root, 'result.json'), 'utf8'));
    assert.equal(result.kind, 'local-dev-native-smoke'); assert.equal(result.nativeProbe, 'passed'); assert.equal(result.freshManagerInspect, 'passed');
    assert.equal(result.confirmedClosed, true); assert.equal(result.mode, 'dev'); assert.equal(result.nodeVersion, 'v22.22.1');
    assert.ok(result.files > 1000); assert.ok(result.payloadBytes > 10 * 1024 * 1024); assert.equal(result.sourceCommit, result.acceptedCommit);
    t.diagnostic(JSON.stringify(result)); complete = true;
  } finally {
    if (cancel) t.signal.removeEventListener('abort', cancel);
    if (!complete) { capture.retain(new Error('Full dev fixture did not complete')); t.diagnostic(`Failed/uncertain smoke data retained at ${root}; private tooling at ${runtime.directory}`); }
    try { await allowDevFixtureLinks(capture); } catch (cause) { capture.retain(cause); }
    try { await capture.cleanup(); } finally { await runtime.cleanup(); }
  }
});

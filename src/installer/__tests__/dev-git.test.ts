import { test } from 'node:test';
import type { TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { realpathSync } from 'node:fs';
import { join } from 'node:path';
import { once } from 'node:events';
import { node22Fixture, trackRuntimeFixtureConsumer } from './_runtime-fixture.js';
import { spawnFixture } from '../../daemon/tools/__tests__/_proc.js';
import { ownedRuntimeHome } from './_owned-runtime-home.js';
import { allowDevFixtureLinks } from './_dev-fixture-links.js';
async function scenario(name: string, t: TestContext): Promise<void> {
  const capture = await ownedRuntimeHome('idg-'), root = capture.root, node = await node22Fixture().catch(async cause => { await capture.cleanup(); throw cause; });
  let complete = false;
  t.diagnostic(`Dev Git fixture evidence (${name}): ${root}; runtime executable: ${node.executable}`);
  try {
    const child = trackRuntimeFixtureConsumer(capture, node.trackChild(spawnFixture(node.executable, [realpathSync('src/installer/__tests__/dev-git-fixture.mjs'), root, name], { env: { ...process.env, NODE_OPTIONS: '', NODE_PATH: '' }, stdio: ['ignore', 'pipe', 'pipe'] }))); let output = '';
    child.stdout!.on('data', value => { output += String(value); }); child.stderr!.on('data', value => { output += String(value); });
    assert.equal((await once(child, 'close'))[0], 0, output);
    t.signal.throwIfAborted();
    complete = true;
  } finally {
    if (!complete) { capture.retain(new Error('Dev Git fixture did not complete')); t.diagnostic(`Failed Dev Git fixture retained at ${root}`); }
    try { await allowDevFixtureLinks(capture); } catch (cause) { capture.retain(cause); }
    try { await capture.cleanup(); } finally { await node.cleanup(); }
  }
}
test('selected-repo-branch-exact-commit-and-unrelated-branch-never-selected', async t => { await scenario('exact', t); });
test('dirty-conflicting-missing-or-foreign-selected-checkout-preserved', async t => { await scenario('preserve', t); });
test('read-only-dev-check-never-fetches-builds-or-writes-install-state', async t => { await scenario('readonly', t); });
test('offer-moves-before-acceptance-is-stale-after-acceptance-remains-pinned', async t => { await scenario('pinned', t); });

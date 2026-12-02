import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ChildProcess } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { ownedRuntimeHome } from './_owned-runtime-home.js';
import { once } from 'node:events';
import { node22Fixture, trackRuntimeFixtureConsumer } from './_runtime-fixture.js';
import { spawnFixture, stopOwnedChildren } from '../../daemon/tools/__tests__/_proc.js';

async function scenario(mode: string): Promise<void> {
  const runtime = await node22Fixture();
  try {
    for (const profile of ['normal', 'slow-vm']) {
      const capture = await ownedRuntimeHome(mode === 'qualifier-early-failure' ? 'qe-' : 'insrc-runtime-budget-'), children: ChildProcess[] = [];
      try {
        const child = runtime.trackChild(spawnFixture(runtime.executable,
          [realpathSync('src/installer/__tests__/qualification-runtime-fixture.mjs'), capture.root, mode],
          { env: { ...process.env, NODE_OPTIONS: '', NODE_PATH: '', INSRC_QUALIFICATION_PROFILE: profile }, stdio: ['ignore', 'pipe', 'pipe'] }));
        trackRuntimeFixtureConsumer(capture, child); children.push(child); const closed = once(child, 'close');
        let output = '';
        child.stdout!.on('data', data => { output += String(data); }); child.stderr!.on('data', data => { output += String(data); });
        assert.equal((await closed)[0], 0, output);
      } finally {
        try { await stopOwnedChildren(children); } catch (cause) { capture.retain(cause); throw cause; }
        finally { await capture.cleanup(); }
      }
    }
  } finally { await runtime.cleanup(); }
}
test('slow-vm-runtime-download-verification-and-decoder-drain-have-no-hidden-normal-cap', async () => { await scenario('timers'); });
test('profile-never-waives-positive-resource-or-process-closure', async () => { await scenario('closure'); });
test('normal-runtime-identity-inventory-worker-wire-and-controller-schema-remain-unchanged', async () => { await scenario('compatibility'); });

test('native qualifier preserves a pre-publication runtime failure and closes its original resources', async () => { await scenario('qualifier-early-failure'); });

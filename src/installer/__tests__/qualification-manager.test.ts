import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ChildProcess } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { ownedRuntimeHome } from './_owned-runtime-home.js';
import { allowDevFixtureLinks } from './_dev-fixture-links.js';
import { once } from 'node:events';
import { completeNode22Fixture, trackRuntimeFixtureConsumer } from './_runtime-fixture.js';
import { spawnFixture, stopOwnedChildren } from '../../daemon/tools/__tests__/_proc.js';

test('slow-profile-reaches-real-manager-worker-and-private-npm', async () => {
  const runtime = await completeNode22Fixture(), children: ChildProcess[] = [];
  let capture: Awaited<ReturnType<typeof ownedRuntimeHome>> | undefined;
  try {
    capture = await ownedRuntimeHome('insrc-profile-manager-');
    const child = runtime.trackChild(spawnFixture(runtime.executable,
      ['--import', realpathSync('src/installer/qualification-time-budgets.mjs'), realpathSync('src/installer/__tests__/dev-manager-fixture.mjs'), capture.root, runtime.directory, 'profile'],
      { env: { ...process.env, NODE_OPTIONS: '', NODE_PATH: '', INSRC_QUALIFICATION_PROFILE: 'slow-vm' }, stdio: ['ignore', 'pipe', 'pipe'] }));
    trackRuntimeFixtureConsumer(capture, child); children.push(child); const closed = once(child, 'close');
    let output = '';
    child.stdout!.on('data', data => { output = (output + String(data)).slice(-32768); });
    child.stderr!.on('data', data => { output = (output + String(data)).slice(-32768); });
    assert.equal((await closed)[0], 0, output);
  } finally {
    try {
      try { await stopOwnedChildren(children); if (capture) await allowDevFixtureLinks(capture); }
      catch (cause) { capture?.retain(cause); throw cause; }
      finally { await capture?.cleanup(); }
    } finally { await runtime.cleanup(); }
  }
});

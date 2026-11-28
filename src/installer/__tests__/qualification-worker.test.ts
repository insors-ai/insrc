import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { ownedRuntimeHome } from './_owned-runtime-home.js';
import { once } from 'node:events';
import { node22Fixture, trackRuntimeFixtureConsumer } from './_runtime-fixture.js';
import { devRuntimeFixture } from './_dev-runtime-fixture.js';
import { spawnFixture, stopOwnedChildren } from '../../daemon/tools/__tests__/_proc.js';

let capture: Awaited<ReturnType<typeof ownedRuntimeHome>>, root: string, executable: Awaited<ReturnType<typeof node22Fixture>>;
before(async () => {
  capture = await ownedRuntimeHome('insrc-worker-budget-'); root = capture.root;
  executable = await node22Fixture();
  await devRuntimeFixture(join(root, 'home'), { os: process.platform as 'darwin' | 'linux' | 'win32', arch: process.arch as 'arm64' | 'x64', baseline: 'fixture' }, 'worker-budget', capture);
});
after(async () => { try { await capture?.cleanup(); } finally { await executable?.cleanup(); } });
async function scenario(mode: string): Promise<void> {
  for (const profile of ['normal', 'slow-vm']) {
    const directory = mkdtempSync(join(root, mode));
    const child = trackRuntimeFixtureConsumer(capture, executable.trackChild(spawnFixture(executable.executable,
      [realpathSync('src/installer/__tests__/qualification-worker-fixture.mjs'), directory, join(root, 'home'), mode],
      { env: { ...process.env, NODE_OPTIONS: '', NODE_PATH: '', INSRC_QUALIFICATION_PROFILE: profile }, stdio: ['ignore', 'pipe', 'pipe'] })));
    const children = [child], closed = once(child, 'close');
    let output = '';
    child.stdout!.on('data', data => { output += String(data); }); child.stderr!.on('data', data => { output += String(data); });
    try { assert.equal((await closed)[0], 0, output); }
    finally { await stopOwnedChildren(children); }
  }
}
test('child-budget-is-parent-remaining-minus-reserve-after-runtime-setup', async () => { await scenario('remaining'); });
test('parent-cooperative-reserve-covers-worker-drain-and-final-evidence', async () => { await scenario('reserve'); });
test('closed-worker-without-final-proof-cannot-produce-prepared-result', async () => { await scenario('missing-proof'); });

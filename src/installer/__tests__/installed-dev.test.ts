import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { realpathSync } from 'node:fs';
import { join } from 'node:path';
import { once } from 'node:events';
import { archiveFixture } from './_runtime-fixture.js';
import { runtimeArchive } from '../runtime-policy.js';
import { spawnFixture } from '../../daemon/tools/__tests__/_proc.js';
import { ownedRuntimeHome } from './_owned-runtime-home.js';
import { allowDevFixtureLinks } from './_dev-fixture-links.js';
const capture = await ownedRuntimeHome('idi-'), root = capture.root;
let runtimeDirectory: string;
before(async () => {
  const archive = await archiveFixture(), identity = runtimeArchive({ os: process.platform as 'darwin' | 'linux' | 'win32', arch: process.arch as 'arm64' | 'x64' });
  const quote = (value: string) => "'" + value.replaceAll("'", "''") + "'";
  const child = process.platform === 'win32' ? spawnFixture('powershell.exe', ['-NoProfile', '-Command', `Expand-Archive -LiteralPath ${quote(archive)} -DestinationPath ${quote(root)}`], { stdio: 'ignore' })
    : spawnFixture('tar', ['-xzf', archive, '-C', root, `${identity.root}/bin/node`, `${identity.root}/lib/node_modules/npm`, `${identity.root}/include/node`, `${identity.root}/LICENSE`], { stdio: 'ignore' });
  capture.trackChild(child); assert.equal((await once(child, 'close'))[0], 0); runtimeDirectory = join(root, identity.root);
});
after(async () => {
  try { await allowDevFixtureLinks(capture); } catch (cause) { capture.retain(cause); }
  await capture.cleanup();
});
async function scenario(name: string): Promise<void> {
  const child = spawnFixture(join(runtimeDirectory, process.platform === 'win32' ? 'node.exe' : 'bin/node'), [realpathSync('src/installer/__tests__/installed-dev-fixture.mjs'), root, runtimeDirectory, name],
    { env: { ...process.env, NODE_OPTIONS: '', NODE_PATH: '' }, stdio: ['ignore', 'pipe', 'pipe'] });
  capture.trackChild(child); let output = '';
  child.stdout!.on('data', data => { output = (output + String(data)).slice(-32_768); }); child.stderr!.on('data', data => { output = (output + String(data)).slice(-32_768); });
  assert.equal((await once(child, 'close'))[0], 0, output);
}
test('dev-open-verify-and-fresh-manager-reopen-never-fetch-or-build', async () => { await scenario('inspect'); });
test('dev-common-handoff-selects-candidate-bootstrap-runtime-and-retains-mode', async () => { await scenario('handoff'); });
test('bundle-offer-receipt-and-required-sibling-admission-regressions-preserved', async () => { await scenario('modes'); });

import assert from 'node:assert/strict';
import { realpathSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { once } from 'node:events';
import { assertSupportedVersion } from '../../../scripts/test-harness/context.mjs';
import { runtimeArchive, runtimeProfile } from '../runtime-policy.js';
import { officialFixtureAsset } from './_official-runtime-input.js';
import { spawnFixture, stopOwnedChildren } from '../../daemon/tools/__tests__/_proc.js';
import type { ChildProcess } from 'node:child_process';
import { ownedRuntimeHome } from './_owned-runtime-home.js';
export async function archiveFixture(): Promise<string> {
  if (process.platform !== 'darwin' && process.platform !== 'linux' && process.platform !== 'win32') throw new Error('POSIX fixture requires native Linux/macOS; Windows qualification is separate');
  if (process.arch !== 'arm64' && process.arch !== 'x64') throw new Error('Unsupported fixture architecture');
  const archive = runtimeArchive({ os: process.platform, arch: process.arch });
  const cache = join(realpathSync(tmpdir()), `insrc-test-node-${archive.sha256}.${process.platform === 'win32' ? 'zip' : 'tar.gz'}`);
  return officialFixtureAsset(cache, { ...archive, bytes: runtimeProfile({ os: process.platform, arch: process.arch }).archiveBytes });
}

/** Validator may run under a foreign host Node. Provision a verified fixture Node
 * before creating any coordinator; never relax its runtime admission. */
export interface NodeFixture {
  executable: string;
  trackChild<T extends ChildProcess>(child: T): T;
  cleanup(): Promise<void>;
}
/** These source-controlled fixture programs return success only after their
 * nested owned runs drain. A failed program cannot certify those independent
 * actors, even when its own process group closes. Retain its tooling instead. */
export function trackRuntimeFixtureConsumer<T extends ChildProcess>(capture: Awaited<ReturnType<typeof ownedRuntimeHome>>, child: T): T {
  capture.trackChild(child);
  capture.trackResource(new Promise<void>((resolve, reject) => {
    child.once('close', (code, signal) => {
      if (code === 0 && signal === null) resolve();
      else reject(new Error('Fixture consumer did not confirm nested owned-run completion; retain its private tooling'));
    });
  }));
  return child;
}
export async function node22Fixture(): Promise<NodeFixture> {
  try { assertSupportedVersion(process.version); if (process.version === 'v22.22.1') return { executable: process.execPath, trackChild: child => child, async cleanup() {} }; }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== 'harness-runtime-unsupported') throw error; }
  const archive = await archiveFixture();
  const capture = await ownedRuntimeHome('insrc-fixture-node-'), root = capture.root;
  try {
    const identity = runtimeArchive({ os: process.platform as 'darwin' | 'linux' | 'win32', arch: process.arch as 'arm64' | 'x64' });
    const quote = (value: string) => "'" + value.replaceAll("'", "''") + "'";
    const child = process.platform === 'win32'
      ? spawnFixture('powershell.exe', ['-NoProfile', '-Command', `Expand-Archive -LiteralPath ${quote(archive)} -DestinationPath ${quote(root)}`], { stdio: 'ignore' })
      : spawnFixture('tar', ['-xzf', archive, '-C', root, `${identity.root}/bin/node`], { stdio: 'ignore' });
    capture.trackChild(child); const [code] = await once(child, 'close'); assert.equal(code, 0); await stopOwnedChildren([child]);
    return { executable: join(root, identity.root, process.platform === 'win32' ? 'node.exe' : 'bin/node'), trackChild: child => trackRuntimeFixtureConsumer(capture, child), cleanup: () => capture.cleanup() };
  } catch (cause) {
    try { await capture.cleanup(); } catch (failure) { throw new AggregateError([cause, failure], 'Runtime fixture allocation/closure failed; original root retained'); }
    throw cause;
  }
}

/** Complete release-owned tooling for real dev preparation, independent of the
 * invoking test runner's Node/npm installation. */
export async function completeNode22Fixture(): Promise<NodeFixture & { directory: string }> {
  const archive = await archiveFixture(), capture = await ownedRuntimeHome('idn-'), root = capture.root;
  const quote = (value: string) => "'" + value.replaceAll("'", "''") + "'";
  try {
    const identity = runtimeArchive({ os: process.platform as 'darwin' | 'linux' | 'win32', arch: process.arch as 'arm64' | 'x64' });
    const child = process.platform === 'win32'
      ? spawnFixture('powershell.exe', ['-NoProfile', '-Command', `Expand-Archive -LiteralPath ${quote(archive)} -DestinationPath ${quote(root)}`], { stdio: 'ignore' })
      : spawnFixture('tar', ['-xzf', archive, '-C', root, `${identity.root}/bin/node`, `${identity.root}/lib/node_modules/npm`, `${identity.root}/include/node`, `${identity.root}/LICENSE`], { stdio: 'ignore' });
    capture.trackChild(child); assert.equal((await once(child, 'close'))[0], 0); await stopOwnedChildren([child]);
    const directory = join(root, identity.root);
    if (process.platform === 'win32') for (const alias of ['npm', 'npm.cmd', 'npm.ps1', 'npx', 'npx.cmd', 'npx.ps1', 'corepack', 'corepack.cmd', 'corepack.ps1']) rmSync(join(directory, alias), { force: true });
    return { directory, executable: join(directory, process.platform === 'win32' ? 'node.exe' : 'bin/node'), trackChild: child => trackRuntimeFixtureConsumer(capture, child), cleanup: () => capture.cleanup() };
  } catch (cause) {
    try { await capture.cleanup(); } catch (failure) { throw new AggregateError([cause, failure], 'Complete runtime fixture allocation/closure failed; original root retained'); }
    throw cause;
  }
}

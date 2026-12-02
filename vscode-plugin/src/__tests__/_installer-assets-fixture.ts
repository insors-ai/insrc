import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { renderInstallerBootstrap } from '../../../scripts/render-installer-bootstrap.mjs';
import { privateRuntimeIdentity } from '../../../src/installer/runtime-policy.js';
import type { Target } from '../../../src/installer/contracts.js';
import type { InstallerAssetBytes } from '../installer-assets.js';

const sha256 = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
const json = (value: unknown) => Buffer.from(JSON.stringify(value));

/** Synthetic publisher-format metadata for the packaging gate, not native qualification evidence. */
export function fixtureAssets(target: Target, publication = 'qualified', transform: (source: string) => string = source => source): InstallerAssetBytes {
  const sourceCommit = '1'.repeat(40);
  const releaseId = 'release-id';
  const asset = (name: string, digit: string) => ({ url: `https://example.invalid/${name}`, bytes: 42, sha256: digit.repeat(64) });
  const payload = asset('payload', '2');
  const bootstrap = asset('bootstrap', '3');
  const native = asset('native', '4');
  const manifest = { schemaVersion: 1, releaseId, sourceCommit, target, runtime: privateRuntimeIdentity(target),
    payloadSha256: payload.sha256, daemonEntry: 'out/daemon/index.js', managerEntry: 'manager.mjs',
    tuiEntry: 'out/cli/index.js', protocolVersion: 1, compatiblePredecessors: [], migrations: [] };
  const script = Buffer.from(transform(renderInstallerBootstrap('posix', {
    [`${target.os}-${target.arch}`]: { target, bootstrap, native },
  })));
  return {
    'release.json': json({ schemaVersion: 2, publication, manifest, inventorySha256: '5'.repeat(64), payload, bootstrap, native }),
    'install.sh': script,
    'installer-assets.json': json({ schemaVersion: 1, publication, scriptVersion: releaseId, sourceCommit,
      assets: { 'install.sh': { sha256: sha256(script), bytes: script.length } } }),
  };
}

export async function writeAssets(directory: string, files: Partial<InstallerAssetBytes>) {
  await mkdir(directory, { recursive: true });
  for (const [name, bytes] of Object.entries(files)) await writeFile(join(directory, name), bytes);
}

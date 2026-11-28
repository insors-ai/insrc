import fs from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { runtimeArchive, runtimePolicy } from '../runtime-policy.js';
import { officialFixtureAsset, fixtureCacheDirectory } from './_official-runtime-input.js';
const targets = Object.keys(runtimePolicy.archives) as (keyof typeof runtimePolicy.archives)[];
/** Official byte fixtures, like _runtime-fixture.ts. Cache only; no target
 * executable is launched and no installed runtime or policy is written. */
export async function officialInputs(): Promise<string> {
  const directory = join(fs.realpathSync(tmpdir()), 'insrc-test-runtime-profiles-22.22.1');
  await fixtureCacheDirectory(directory);
  const assets = targets.map(key => {
    const archive = runtimeArchive({ os: key.split('-')[0] as 'darwin' | 'linux' | 'win32', arch: key.split('-')[1] as 'arm64' | 'x64' });
    return { ...archive, bytes: runtimePolicy.profiles[key].archiveBytes };
  }).concat([runtimePolicy.supplemental.headers, ...Object.values(runtimePolicy.supplemental.libraries)].map(asset => ({ ...asset, root: '' })));
  for (const asset of assets) {
    const relative = new URL(asset.url).pathname.split('/v22.22.1/')[1]!;
    const file = join(directory, relative);
    const parent = join(file, '..');
    if (parent !== directory) await fixtureCacheDirectory(parent);
    await officialFixtureAsset(file, asset);
  }
  return directory;
}

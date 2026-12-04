/** Actual shared-store runtime for isolated dev fixtures; never the host daemon. */
import { execFileSync } from 'node:child_process';
import { createReadStream, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import type { Target } from '../contracts.js';
import { InstallerError } from '../contracts.js';
import { ControllerStore } from '../controller-store.js';
import { resolveInstallationLocation } from '../location.js';
import { controlBinding } from '../native.js';
import { runtimeArchive, runtimeStorePaths } from '../runtime-policy.js';
import { verifyRuntimeEntry } from '../runtime-store.js';
import { archiveFixture } from './_runtime-fixture.js';
import type { ownedRuntimeHome } from './_owned-runtime-home.js';
export async function devRuntimeFixture(home: string, target: Target, installationId = 'fixture', capture?: Awaited<ReturnType<typeof ownedRuntimeHome>>, seedHome?: string) {
  mkdirSync(home, { recursive: true, mode: 0o700 });
  controlBinding().protect(home);
  const location = resolveInstallationLocation(installationId, { home, ...(process.platform === 'win32' ? { userSid: controlBinding().userSid() } : {}) });
  const identity = { version: '22.22.1', target, sha256: runtimeArchive(target).sha256, relativeExecutable: target.os === 'win32' ? 'node.exe' : 'bin/node' };
  const store = ControllerStore.acquire(location); let archive: string | undefined;
  try {
    if (seedHome !== undefined) {
      const source = runtimeStorePaths(seedHome, identity).root;
      const destination = runtimeStorePaths(home, identity).root;
      await verifyRuntimeEntry(source, identity);
      mkdirSync(dirname(destination), { recursive: true, mode: 0o700 });
      // Copy the sealed entry into this fixture's owned home. ensureRuntime
      // verifies the copy before it returns any executable path.
      execFileSync('cp', ['--archive', '--no-target-directory', '--reflink=auto', '--', source, destination]);
    }
    const runtime = await store.ensureRuntime(identity, { transport: async url => {
      if (url.href !== runtimeArchive(target).url || target.os !== process.platform || target.arch !== process.arch) throw new InstallerError('download-invalid', 'Unknown dev runtime fixture URL or target');
      archive ??= await archiveFixture();
      const body = createReadStream(archive), closed = new Promise<void>(resolve => body.once('close', resolve));
      capture?.trackResource(closed);
      return { status: 200, body, closed };
    } });
    return { location, identity, runtime };
  } catch (cause) {
    if ((cause as { code?: string }).code === 'resource-close-uncertain') capture?.retain(cause);
    throw cause;
  } finally { store.close(); }
}

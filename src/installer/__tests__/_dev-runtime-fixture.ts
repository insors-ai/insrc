/** Actual shared-store runtime for isolated dev fixtures; never the host daemon. */
import { createReadStream, mkdirSync } from 'node:fs';
import type { Target } from '../contracts.js';
import { InstallerError } from '../contracts.js';
import { ControllerStore } from '../controller-store.js';
import { resolveInstallationLocation } from '../location.js';
import { controlBinding } from '../native.js';
import { runtimeArchive } from '../runtime-policy.js';
import { archiveFixture } from './_runtime-fixture.js';
import type { ownedRuntimeHome } from './_owned-runtime-home.js';
export async function devRuntimeFixture(home: string, target: Target, installationId = 'fixture', capture?: Awaited<ReturnType<typeof ownedRuntimeHome>>) {
  mkdirSync(home, { recursive: true, mode: 0o700 });
  controlBinding().protect(home);
  const location = resolveInstallationLocation(installationId, { home, ...(process.platform === 'win32' ? { userSid: controlBinding().userSid() } : {}) });
  const identity = { version: '22.22.1', target, sha256: runtimeArchive(target).sha256, relativeExecutable: target.os === 'win32' ? 'node.exe' : 'bin/node' };
  const store = ControllerStore.acquire(location); let archive: string | undefined;
  try {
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

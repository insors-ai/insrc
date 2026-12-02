import { realpath } from 'node:fs/promises';
import { validateRepoPath } from '../db/repos.js';
import {
  captureManagedTempBase, initializeManagedTempAuthority, openManagedTempAuthority,
  TempAuthorityMissingError, TempPathError,
} from '../shared/managed-temp-authority.js';
import type { ProjectTempLocation } from '../shared/managed-temp-authority.js';
import { PATHS } from '../shared/paths.js';

// Captured when the daemon runtime (or its worker) loads, before handling work.
// A later startup uses the existing binding even if its OS temp environment differs.
const startupTempBase = captureManagedTempBase();

async function daemonTempAuthority() {
  const state = process.env['INSRC_MANAGED_TEMP_STATE'] ?? PATHS.managedTempAuthority;
  try {
    return await openManagedTempAuthority(state);
  } catch (error) {
    if (!(error instanceof TempAuthorityMissingError) && (error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    return initializeManagedTempAuthority(startupTempBase, state);
  }
}

export async function resolveManagedProjectTemp(
  input: unknown,
  repos: () => Promise<readonly { path: string }[]>,
): Promise<ProjectTempLocation> {
  const given = (input as { fullProjectPath?: unknown } | null | undefined)?.fullProjectPath;
  const canonical = validateRepoPath(await realpath(validateRepoPath(given)));
  const known = await repos();
  for (const repo of known) {
    const registered = await realpath(repo.path).catch(() => undefined);
    if (registered !== canonical) continue;
    const location = await (await daemonTempAuthority()).resolve(canonical);
    if (location.canonicalPath !== canonical) break;
    return location;
  }
  throw new TempPathError('Managed temp requires an admitted repository checkout');
}

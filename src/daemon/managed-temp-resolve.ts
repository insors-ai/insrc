import { access, lstat, realpath } from 'node:fs/promises';
import { constants } from 'node:fs';
import { basename, dirname, isAbsolute, join, sep } from 'node:path';
import { validateRepoPath } from '../db/repos.js';
import {
  captureManagedTempBase, initializeManagedTempAuthority, openManagedTempAuthority,
  TempAuthorityMissingError, TempPathError,
} from '../shared/managed-temp-authority.js';
import type { ProjectTempLocation } from '../shared/managed-temp-authority.js';
import { PATHS } from '../shared/paths.js';
import { probeManagedTempSupervisor } from '../shared/managed-temp-launch.js';
import type { ManagedTempReadiness } from '../shared/managed-temp-ipc.js';

// Captured when the daemon runtime (or its worker) loads, before handling work.
// A later startup uses the existing binding even if its OS temp environment differs.
const startupTempBase = captureManagedTempBase();

function authorityPath(): string {
  return process.env['INSRC_MANAGED_TEMP_STATE'] ?? PATHS.managedTempAuthority;
}

export async function daemonTempAuthority() {
  const state = authorityPath();
  try {
    return await openManagedTempAuthority(state);
  } catch (error) {
    if (!(error instanceof TempAuthorityMissingError) && (error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    return initializeManagedTempAuthority(startupTempBase, state);
  }
}

export class ManagedTempScopeDenied extends TempPathError {}

export async function admitManagedTempProject(given: unknown, repos: () => Promise<readonly { path: string }[]>): Promise<string> {
  let canonical: string;
  try {
    canonical = validateRepoPath(await realpath(validateRepoPath(given)));
  } catch (cause) {
    throw new ManagedTempScopeDenied('Managed temp requires an admitted repository checkout', { cause });
  }
  const known = await repos();
  for (const repo of known) {
    const registered = await realpath(repo.path).catch(() => undefined);
    if (registered === canonical) return canonical;
  }
  throw new ManagedTempScopeDenied('Managed temp requires an admitted repository checkout');
}

export async function resolveManagedProjectTemp(
  input: unknown,
  repos: () => Promise<readonly { path: string }[]>,
): Promise<ProjectTempLocation> {
  const canonical = await admitManagedTempProject((input as { fullProjectPath?: unknown } | null | undefined)?.fullProjectPath, repos);
  const location = await (await daemonTempAuthority()).resolve(canonical);
  if (location.canonicalPath !== canonical) throw new ManagedTempScopeDenied('Managed temp checkout identity changed');
  return location;
}

/** Read-only readiness can precede the first resolution and initializes no authority files. */
export async function checkManagedTempStorage(operation: 'allocate' | 'launch' = 'allocate'): Promise<ManagedTempReadiness> {
  const state = authorityPath();
  if (!isAbsolute(state) || dirname(state) === state) return 'failed';
  try {
    let base: string;
    try {
      base = (await openManagedTempAuthority(state)).payloadBase;
      await access(state, constants.W_OK | constants.X_OK);
    } catch (error) {
      if (!(error instanceof TempAuthorityMissingError) && (error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      await access(dirname(state), constants.W_OK | constants.X_OK);
      base = await realpath(startupTempBase);
    }
    const root = join(base, '.insrc');
    const payload = join(root, 'temp');
    const canonicalState = join(await realpath(dirname(state)), basename(state));
    if (canonicalState === payload || canonicalState.startsWith(`${payload}${sep}`)) return 'failed';
    const baseInfo = await lstat(base);
    if (!baseInfo.isDirectory()) return 'failed';
    for (const [path, mask] of [[root, 0o022], [payload, 0o077]] as const) {
      const info = await lstat(path).catch((error: NodeJS.ErrnoException) => {
        if (error.code === 'ENOENT') return undefined;
        throw error;
      });
      if (info === undefined) break;
      if (!info.isDirectory() || info.dev !== baseInfo.dev || info.uid !== process.getuid?.() || (info.mode & mask) !== 0) return 'failed';
      await access(path, constants.W_OK | constants.X_OK);
    }
    await access(base, constants.W_OK | constants.X_OK);
    return operation === 'launch' && !await probeManagedTempSupervisor() ? 'unsupported' : 'ready';
  } catch {
    return 'failed';
  }
}

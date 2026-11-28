/** Consumer binding to a real resolver result, never an ambient executable root. */
import { realpathSync } from 'node:fs';
import { join } from 'node:path';
import { InstallerError } from './contracts.js';
import type { InstallationLocation, RuntimeIdentity } from './contracts.js';
import type { ResolvedPrivateRuntime } from './runtime-metadata.js';
import { privateRuntimePaths, runtimeStorePaths, runtimeProfile } from './runtime-policy.js';
import { assertIntegrityOperationCurrent, integrityOperationSignals, invalidateIntegrityOperation } from './operation-integrity.js';
import type { IntegrityOperation } from './operation-integrity.js';
import { parseInstaller } from './schemas.js';
const operations = new WeakMap<IntegrityOperation, Map<string, ResolvedPrivateRuntime>>();
function runtimeKey(input: RuntimeIdentity): string {
  const value = parseInstaller('runtime', input);
  return JSON.stringify([value.version, value.target.os, value.target.arch, value.target.baseline, value.sha256, value.relativeExecutable]);
}
/** Reuse only original resolver results in one live process-local operation.
 * Plain data, missing context and new workers independently verify the tree. */
export async function resolveOperationRuntime(location: InstallationLocation, identity: RuntimeIdentity, operation?: IntegrityOperation, options: { signal?: AbortSignal | undefined } = {}): Promise<ResolvedPrivateRuntime> {
  try {
    const scope = operation && assertIntegrityOperationCurrent(operation, location) ? operation : undefined;
    const key = runtimeKey(identity); options.signal?.throwIfAborted();
    let results = scope && operations.get(scope);
    const cached = results?.get(key);
    if (cached) { if (runtimeKey(cached.identity) !== key) throw new InstallerError('runtime-invalid', 'Verified runtime identity changed'); assertIntegrityOperationCurrent(scope, location); return cached; }
    const signals = [...integrityOperationSignals(scope, location), ...(options.signal ? [options.signal] : [])];
    const runtime = await privateRuntimePaths(location, identity, signals.length ? { signal: AbortSignal.any(signals) } : {});
    if (runtimeKey(runtime.identity) !== key) throw new InstallerError('runtime-invalid', 'Resolved runtime differs from its requested identity');
    assertIntegrityOperationCurrent(scope, location); options.signal?.throwIfAborted();
    if (scope) { if (!results) { results = new Map(); operations.set(scope, results); } results.set(key, runtime); }
    return runtime;
  } catch (cause) { invalidateIntegrityOperation(operation); throw cause; }
}
export function assertRuntimeBinding(location: InstallationLocation, runtime: ResolvedPrivateRuntime, requireProcess = true): void {
  if (!runtime?.identity) throw new InstallerError('runtime-invalid', 'A verified runtime result is required');
  const identity = runtime.identity, target = identity.target, paths = runtimeStorePaths(location.home, identity);
  const npm = target.os === 'win32' ? 'node_modules/npm/bin/npm-cli.js' : 'lib/node_modules/npm/bin/npm-cli.js';
  if (target.os !== process.platform || target.arch !== process.arch || runtime.directory !== paths.directory
    || runtime.node !== join(paths.directory, identity.relativeExecutable) || runtime.npmCli !== join(paths.directory, npm)
    || runtime.headers !== paths.directory || runtime.nodeLib !== (target.os === 'win32' ? join(paths.directory, target.arch, 'node.lib') : undefined)
    || runtime.inventorySha256 !== runtimeProfile(target).inventorySha256
    || (requireProcess && (process.version !== `v${identity.version}` || realpathSync(process.execPath) !== runtime.node))) {
    throw new InstallerError('runtime-invalid', 'Consumer is not bound to its exact verified installation runtime');
  }
}
export async function resolveControlRuntime(location: InstallationLocation, identity: RuntimeIdentity,
  options: { signal?: AbortSignal | undefined; integrity?: IntegrityOperation | undefined } = {}): Promise<ResolvedPrivateRuntime> {
  try { const runtime = await resolveOperationRuntime(location, identity, options.integrity, options);
    assertRuntimeBinding(location, runtime); options.signal?.throwIfAborted(); return runtime;
  } catch (cause) { invalidateIntegrityOperation(options.integrity); throw cause; }
}

/** Dev build tooling under the shared verified distribution and existing owner. */
import { constants, lstatSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import type { Stats } from 'node:fs';
import { chmod, copyFile, lstat, mkdir } from 'node:fs/promises';
import { delimiter, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { InstallerError, PRIVATE_NODE_VERSION } from './contracts.js';
import type { Target, InstallationLocation, RuntimeIdentity } from './contracts.js';
import { privateRuntimeEnvironment, runtimePolicy, runtimeStorePaths } from './runtime-policy.js';
import { assertRuntimeBinding, resolveOperationRuntime } from './runtime-binding.js';
import { assertIntegrityOperationCurrent, invalidateIntegrityOperation } from './operation-integrity.js';
import type { IntegrityOperation } from './operation-integrity.js';
import { RUNTIME_LIMITS } from './runtime-metadata.js';
import type { ResolvedPrivateRuntime, RuntimeInventory } from './runtime-metadata.js';
import { canonicalJson, digest } from './release-descriptor.js';
import { readBoundedFile } from './safe-zip.js';
import { assertRelativeFile, assertToken } from './location.js';

export interface DevToolchain { readonly directory: string; readonly node: string; readonly npmCli: string; readonly npxCli: string; readonly nodeGyp: string; readonly headers: string; readonly nodeLib?: string | undefined; readonly target: Target }
export interface DevBuildOwner {
  root: string; active: string; workspace: string; runId: string; runtime: { executable: string };
  record: { phase: string }; budgets: { fileMs: number }; assertOwner(): void;
}
export interface DevCommandScope {
  start(command: string, args: string[], options?: { cwd?: string; env?: NodeJS.ProcessEnv; budgetMs?: number }):
    Promise<{ code: number | null; timedOut?: boolean; interrupted?: boolean; launchError?: string; log: string }>;
  drain(): Promise<boolean>;
}
interface ToolchainProof {
  location: InstallationLocation; runtime: ResolvedPrivateRuntime;
  integrity?: IntegrityOperation | undefined; signal?: AbortSignal | undefined;
  sdkOwner?: (() => void) | undefined; sdkRoot?: Stats | undefined;
}
const verified = new WeakMap<DevToolchain, ToolchainProof>();
const sdks = new WeakMap<() => void, { tools: DevToolchain; source: string; root: string; active: string; workspace: string; runId: string }>();
function regular(root: string, name: string): string {
  const file = join(root, name);
  try {
    let path = file;
    while (path !== root) {
      if (lstatSync(path).isSymbolicLink()) throw new Error('linked');
      path = dirname(path);
    }
    if (!lstatSync(file).isFile()) throw new Error('not regular');
  } catch (cause) { throw new InstallerError('source-prerequisite-missing', `Missing regular private toolchain file: ${name}`, { cause }); }
  return file;
}
/** Resolve policy-bound paths from explicit installation identity. A worker must
 * execute that exact Node; a manager may prepare its environment before launch. */
export async function verifyDevToolchain(location: InstallationLocation, identity: RuntimeIdentity,
  options: { requireCurrentProcess?: boolean | undefined; signal?: AbortSignal | undefined; integrity?: IntegrityOperation | undefined } = {}): Promise<DevToolchain> {
  try {
    const runtime = await resolveOperationRuntime(location, identity, options.integrity, options), target = runtime.identity.target;
    if (process.platform !== target.os || process.arch !== target.arch
      || (options.requireCurrentProcess !== false && (process.version !== `v${PRIVATE_NODE_VERSION}` || realpathSync(process.execPath) !== runtime.node))) {
      throw new InstallerError('runtime-invalid', 'Dev preparation must execute its exact verified private Node');
    }
    const npmRoot = target.os === 'win32' ? 'node_modules/npm' : 'lib/node_modules/npm';
    const value = Object.freeze({ directory: runtime.directory, node: runtime.node, npmCli: runtime.npmCli,
      npxCli: regular(runtime.directory, `${npmRoot}/bin/npx-cli.js`),
      nodeGyp: regular(runtime.directory, `${npmRoot}/node_modules/node-gyp/bin/node-gyp.js`),
      headers: runtime.headers, nodeLib: runtime.nodeLib, target });
    verified.set(value, { location: structuredClone(location), runtime, integrity: options.integrity, signal: options.signal }); return value;
  } catch (cause) { invalidateIntegrityOperation(options.integrity); throw cause; }
}

function assertToolchain(toolchain: DevToolchain): ToolchainProof {
  const proof = verified.get(toolchain);
  if (!proof) throw new InstallerError('runtime-invalid', 'Toolchain must be verified in this worker');
  try {
    assertIntegrityOperationCurrent(proof.integrity, proof.location); proof.signal?.throwIfAborted(); proof.sdkOwner?.();
    if (proof.sdkRoot) {
      const root = lstatSync(toolchain.directory);
      if (!root.isDirectory() || root.isSymbolicLink() || root.dev !== proof.sdkRoot.dev || root.ino !== proof.sdkRoot.ino || root.uid !== proof.sdkRoot.uid) throw new InstallerError('candidate-conflict', 'Owned dev SDK root changed');
    }
    return proof;
  } catch (cause) { invalidateIntegrityOperation(proof.integrity); throw cause; }
}

/** One mutable SDK per original build owner/workspace. Copies are checked against
 * the pinned inventory; they are never a persistent runtime or a Node executable. */
export async function prepareDevSdk(owner: DevBuildOwner, toolchain: DevToolchain): Promise<DevToolchain> {
  const proof = assertToolchain(toolchain);
  try {
    owner.assertOwner(); assertToken(owner.runId);
    const source = canonicalJson({ home: proof.location.home, identity: proof.runtime.identity, inventory: proof.runtime.inventorySha256 });
    if (!['preparing', 'mutating'].includes(owner.record.phase) || realpathSync(owner.runtime.executable) !== proof.runtime.node
      || owner.workspace !== join(owner.root, '.insrc/tmp/test-harness/runs', owner.runId)
      || owner.active !== join(owner.root, '.insrc/tmp/test-harness/active') || realpathSync(owner.workspace) !== owner.workspace) throw new InstallerError('runtime-invalid', 'SDK requires the original owned build workspace');
    const previous = sdks.get(owner.assertOwner);
    if (previous) {
      if (previous.source !== source || previous.root !== owner.root || previous.active !== owner.active || previous.workspace !== owner.workspace || previous.runId !== owner.runId) throw new InstallerError('candidate-conflict', 'SDK owner or source identity changed');
      assertToolchain(previous.tools); return previous.tools;
    }
    if (proof.sdkOwner) throw new InstallerError('candidate-conflict', 'SDK belongs to another build owner');
    const runtime = await resolveOperationRuntime(proof.location, proof.runtime.identity, proof.integrity, { signal: proof.signal });
    assertRuntimeBinding(proof.location, runtime); owner.assertOwner(); proof.signal?.throwIfAborted();
    const bytes = await readBoundedFile(runtimeStorePaths(proof.location.home, runtime.identity).inventory, RUNTIME_LIMITS.inventoryBytes);
    if (digest(bytes) !== runtime.inventorySha256) throw new InstallerError('runtime-invalid', 'SDK source inventory differs from its verified runtime');
    const inventory = JSON.parse(bytes.toString('utf8')) as RuntimeInventory;
    const npmRoot = runtime.identity.target.os === 'win32' ? 'node_modules/npm' : 'lib/node_modules/npm';
    const library = runtime.nodeLib === undefined ? undefined : relative(runtime.directory, runtime.nodeLib).replaceAll('\\', '/');
    const files = inventory.files.filter(file => file.path.startsWith(npmRoot + '/') || file.path.startsWith('include/node/') || file.path === library);
    for (const required of [`${npmRoot}/bin/npm-cli.js`, `${npmRoot}/bin/npx-cli.js`, `${npmRoot}/node_modules/node-gyp/bin/node-gyp.js`, 'include/node/node_version.h', ...(library ? [library] : [])]) {
      if (!files.some(file => file.path === required)) throw new InstallerError('runtime-invalid', 'SDK source inventory lacks required tooling');
    }
    const directory = join(owner.workspace, 'writable-sdk'); await mkdir(directory, { mode: 0o700 });
    const root = await lstat(directory);
    if (!root.isDirectory() || root.isSymbolicLink() || (process.platform !== 'win32' && (root.uid !== process.getuid?.() || (root.mode & 0o7077)))) throw new InstallerError('candidate-conflict', 'SDK root ownership is unsafe');
    for (const file of files) {
      owner.assertOwner(); proof.signal?.throwIfAborted(); assertIntegrityOperationCurrent(proof.integrity, proof.location); assertRelativeFile(file.path);
      const sourceFile = join(runtime.directory, file.path), destination = join(directory, file.path), before = await lstat(sourceFile);
      if (!before.isFile() || before.isSymbolicLink() || before.nlink !== 1 || (process.platform !== 'win32' && (before.uid !== root.uid || (before.mode & 0o777) !== (file.mode & ~0o222)))) throw new InstallerError('runtime-invalid', 'SDK source file differs from the protected distribution');
      await mkdir(dirname(destination), { recursive: true, mode: 0o700 });
      await copyFile(sourceFile, destination, constants.COPYFILE_EXCL); await chmod(destination, file.mode);
      const copied = await readBoundedFile(destination, RUNTIME_LIMITS.entryBytes), after = await lstat(sourceFile);
      if (copied.length !== file.bytes || digest(copied) !== file.sha256 || !after.isFile() || after.isSymbolicLink() || after.nlink !== 1
        || before.dev !== after.dev || before.ino !== after.ino || before.mode !== after.mode || before.size !== after.size || before.mtimeMs !== after.mtimeMs || before.ctimeMs !== after.ctimeMs) throw new InstallerError('runtime-invalid', 'SDK copy differs from its pinned source');
    }
    owner.assertOwner(); proof.signal?.throwIfAborted(); assertIntegrityOperationCurrent(proof.integrity, proof.location);
    const published = await lstat(directory);
    if (!published.isDirectory() || published.isSymbolicLink() || published.dev !== root.dev || published.ino !== root.ino || published.uid !== root.uid) throw new InstallerError('candidate-conflict', 'SDK root changed during its copy');
    const tools: DevToolchain = Object.freeze({ directory, node: runtime.node, npmCli: join(directory, npmRoot, 'bin/npm-cli.js'),
      npxCli: join(directory, npmRoot, 'bin/npx-cli.js'), nodeGyp: join(directory, npmRoot, 'node_modules/node-gyp/bin/node-gyp.js'),
      headers: directory, ...(library ? { nodeLib: join(directory, library) } : {}), target: runtime.identity.target });
    verified.set(tools, { ...proof, runtime, sdkOwner: owner.assertOwner, sdkRoot: root });
    sdks.set(owner.assertOwner, { tools, source, root: owner.root, active: owner.active, workspace: owner.workspace, runId: owner.runId }); return tools;
  } catch (cause) { invalidateIntegrityOperation(proof.integrity); throw cause; }
}
/** Clear foreign coordinator identity before admitting the source worker. */
export function devBuildEnvironment(toolchain: DevToolchain, inherited: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  assertToolchain(toolchain);
  const env = privateRuntimeEnvironment(inherited);
  const controlled = new Set(['node_options', 'node_path', 'node_test_context', 'insrc_test_run_id', 'insrc_test_root', 'insrc_node_headers', 'insrc_node_lib', 'insrc_native_cc',
    'npm_config_target', 'npm_config_runtime', 'npm_config_arch', 'npm_config_platform', 'npm_config_nodedir', 'npm_config_disturl',
    'npm_config_node_options', 'npm_config_node_gyp', 'npm_config_node_version', 'npm_config_ignore_scripts', 'npm_config_omit',
    'npm_config_optional', 'npm_config_include', 'npm_config_global', 'npm_config_prefix', 'npm_config_script_shell',
    'npm_config_force_process_config', 'npm_config_build_from_source', 'npm_execpath', 'npm_node_execpath', 'pythondontwritebytecode']);
  for (const key of Object.keys(env)) if (controlled.has(key.toLowerCase())) delete env[key];
  // Environment values override ambient project/user npm runtime settings; registry
  // authentication and Git/SSH delegation remain untouched and are never logged.
  Object.assign(env, { npm_config_target: PRIVATE_NODE_VERSION, npm_config_runtime: 'node', npm_config_arch: toolchain.target.arch,
    npm_config_platform: toolchain.target.os, npm_config_nodedir: toolchain.headers, npm_config_disturl: 'https://nodejs.org/dist',
    npm_config_node_options: '', npm_config_node_gyp: toolchain.nodeGyp, npm_config_ignore_scripts: 'false', npm_config_omit: '', npm_config_include: 'optional',
    npm_config_global: 'false', npm_node_execpath: toolchain.node, npm_execpath: toolchain.npmCli,
    // Keep Python execution deterministic, including when npm/node-gyp is
    // copied into the writable SDK. The canonical distribution stays exact.
    PYTHONDONTWRITEBYTECODE: '1' });
  env['PATH'] = [dirname(toolchain.node), env['PATH'] ?? ''].join(delimiter);
  env['INSRC_NODE_HEADERS'] = join(toolchain.headers, 'include/node');
  if (toolchain.nodeLib !== undefined) env['INSRC_NODE_LIB'] = toolchain.nodeLib;
  return env;
}

/** Private per-run aliases protect package scripts that invoke npm/npx by name.
 * No verified distribution or global PATH/config is modified. */
export function ownedDevBuildEnvironment(owner: DevBuildOwner, toolchain: DevToolchain, inherited: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const proof = assertToolchain(toolchain);
  try {
    owner.assertOwner();
    const allocation = sdks.get(owner.assertOwner);
    if (proof.sdkOwner !== owner.assertOwner || !allocation || allocation.tools !== toolchain || allocation.root !== owner.root
      || allocation.active !== owner.active || allocation.workspace !== owner.workspace || allocation.runId !== owner.runId) throw new InstallerError('runtime-invalid', 'Owned build aliases require this workspace verified writable SDK');
    if (!['preparing', 'mutating'].includes(owner.record.phase) || realpathSync(owner.runtime.executable) !== toolchain.node
      || !isAbsolute(owner.workspace) || relative(owner.root, owner.workspace).startsWith('..')) throw new InstallerError('runtime-invalid', 'Private tools require the accepted checkout writer');
    const bin = join(owner.workspace, 'private-bin');
    try { mkdirSync(bin, { mode: 0o700 }); } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error; }
    if (!lstatSync(bin).isDirectory() || lstatSync(bin).isSymbolicLink()) throw new InstallerError('path-invalid', 'Private aliases must be an owned real directory');
    const quote = (value: string) => "'" + value.replaceAll("'", "'\\''") + "'";
    const batchQuote = (value: string) => '"' + value.replaceAll('%', '%%') + '"';
    for (const [name, cli] of [['npm', toolchain.npmCli], ['npx', toolchain.npxCli]] as const) {
      const file = join(bin, toolchain.target.os === 'win32' ? `${name}.cmd` : name);
      const content = toolchain.target.os === 'win32'
        ? `@echo off\r\nsetlocal DisableDelayedExpansion\r\n${batchQuote(toolchain.node)} ${batchQuote(cli)} %*\r\nexit /b %errorlevel%\r\n`
        : `#!/bin/sh\nexec ${quote(toolchain.node)} ${quote(cli)} "$@"\n`;
      try { writeFileSync(file, content, { flag: 'wx', mode: 0o700 }); }
      catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST' || !lstatSync(file).isFile() || lstatSync(file).isSymbolicLink()
          || readFileSync(file, 'utf8') !== content) throw new InstallerError('candidate-conflict', 'Private npm alias changed');
      }
    }
    owner.assertOwner();
    const env = devBuildEnvironment(toolchain, inherited);
    env['PATH'] = [dirname(toolchain.node), bin, inherited['PATH'] ?? ''].join(delimiter);
    env['INSRC_TEST_RUN_ID'] = owner.runId; env['INSRC_TEST_ROOT'] = owner.root;
    return env;
  } catch (cause) { invalidateIntegrityOperation(proof.integrity); throw cause; }
}

export async function checkDevPrerequisites(owner: DevBuildOwner, scope: DevCommandScope, toolchain: DevToolchain, env: NodeJS.ProcessEnv): Promise<void> {
  owner.assertOwner(); assertToolchain(toolchain);
  const probes = toolchain.target.os === 'win32'
    ? [['git', '--version'], ['cl.exe', '/?'], ['powershell.exe', '-NoProfile', '-Command', '$PSVersionTable.PSVersion.ToString()']]
    : [['git', '--version'], ['cc', '--version'], ['tar', '--version']];
  for (const [command, ...args] of probes) {
    const result = await scope.start(command!, args, { cwd: owner.root, env, budgetMs: owner.budgets.fileMs });
    if (result.code !== 0 || result.timedOut || result.interrupted || result.launchError) throw new InstallerError('source-prerequisite-missing', `Required source build tool is unavailable: ${command}`);
    owner.assertOwner();
  }
}
export async function installDevDependencies(owner: DevBuildOwner, scope: DevCommandScope, toolchain: DevToolchain, env: NodeJS.ProcessEnv): Promise<void> {
  owner.assertOwner(); assertToolchain(toolchain);
  const helpers = await loadDevBuildHelpers(owner);
  await helpers.withWriter(owner, scope, async () => {
    const result = await scope.start(toolchain.node, [toolchain.npmCli, 'ci', '--include=dev', '--include=optional', '--ignore-scripts=false', '--no-audit', '--no-fund'],
      { cwd: owner.root, env, budgetMs: owner.budgets.fileMs });
    if (result.code !== 0 || result.timedOut || result.interrupted || result.launchError) throw new InstallerError('source-build-failed', 'Private npm ci failed');
    owner.assertOwner();
  });
}
export async function loadDevBuildHelpers(owner: DevBuildOwner): Promise<{
  buildStages: (run: unknown, options: { npmCli: string }) => string[][];
  prepareBuild: (...args: unknown[]) => Promise<unknown>;
  withWriter: <T>(run: DevBuildOwner, scope: DevCommandScope, work: () => Promise<T>) => Promise<T>;
}> {
  owner.assertOwner();
  const helper = regular(realpathSync(owner.root), 'scripts/test-harness/build.mjs');
  return import(pathToFileURL(resolve(helper)).href);
}
